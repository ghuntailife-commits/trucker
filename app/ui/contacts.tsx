'use client';
// Contacts: every contact on every list, with search, filters, details, edits, add, import and delete.
import { readTableFile, TABLE_FILES } from '../../src/contacts/fileText';
import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { searchContacts } from '../../src/search/conditions';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { saidNotInterested, tagKind, tagShort } from '../../src/rules/tags';
import {ContactInsights} from './contactInsights';
import {contactSignals,signals,type Signal} from '../../src/contacts/signals';
import { useContactDisplay, ContactGuide } from './contactDisplay';
import { addDays, md, mdTime, contactTz, startOfDay } from '../../src/rules/time';
import { lastTexted, notesNewestFirst } from '../../src/rules/notes';
import { parseTable, toCsv } from '../../src/contacts/csv';
import { HardcardPhotos, HardcardPhotoUpload } from './hcPhotos';
import { IMPORT_COLUMNS, WORKED_COLUMNS, planImport, dropHeader, type ImportLine, type OtherHolder } from '../../src/contacts/importer';
import { loadAllContacts } from '../../src/live/allContacts';
import { useRangePick } from './rangePick';
import { badDates, badToFind, inUse } from '../../src/contacts/badNumbers';
import { dncSince, DNC_HOLD_MS, inDncHold } from '../../src/optout/mark';
import { optedOut } from '../../src/optout/optOut';
import { fmtPhone } from '../../src/contacts/phones';
import { needsGroup } from '../../src/contacts/needs';
import { EDIT_LABELS, STATUS_PICK, editFieldsOf, planEdit, type EditFields } from '../../src/contacts/edit';
import { TZ, ZONE_NAME, Dialog, saveText, NoteText, ShowCount, Reach, SpouseLine } from './shared';
import { CtxMenu, contactEntries, RemoveDialog, HoldNote } from './contactActions';
import { PeoplePanel } from './pos';
import { isHeld, holdLabel } from '../../src/rules/hold';
import { useSort } from './sort';
import { DialListBuilder, useSavedFilters, MultiPick } from './dialList';
import { bestTime, goodNow, lastReached, pickupByLocalHour, dialable } from '../../src/contacts/dialList';
import { Board, boardOrder, RecordPanel, VIEWS, REVIEW_VIEWS, ALL_VIEWS, VIEW_COLOR, inView, lostDeals, nextStep, type Layout, type View } from './contactsNext';

type D = ReturnType<typeof useDialer>;
type Group = 'all' | 'working' | 'callback' | 'appt' | 'notint' | 'bad' | 'needs' | 'dnc' | 'sold' | 'held';
const GROUPS: [Group, string][] = [['all', 'All'], ['working', 'Working'], ['callback', 'Callbacks'], ['appt', 'Appointments'],
  ['notint', 'Not interested'], ['bad', 'Bad number'], ['needs', 'Needs number'], ['dnc', 'Do not call'], ['sold', 'Sold'], ['held', 'Paused']];
const PAGE = 100;

function groupOf(c: Contact): Group {
  if (isHeld(c, Date.now())) return 'held';
  if (needsGroup(c) === 'needs' || needsGroup(c) === 'cannotFind') return 'needs';
  const k = tagKind(c.tag);
  if (k === 'callback') return 'callback';
  if (k === 'scheduled' || k === 'noshow' || k === 'calledInto') return 'appt';
  if (k === 'notInterested' && saidNotInterested(c.tag)) return 'notint';
  if (k === 'bad') return 'bad';
  if (k === 'dnc' || k === 'given') return 'dnc';
  if (k === 'sold' || k === 'presented') return 'sold';
  return 'working';
}
const pillFor = (c: Contact) => {
  const g = groupOf(c);
  if (g === 'held') return [holdLabel(c, Date.now(), TZ), 'Done'];
  if (c.status === 'Cannot Find') return ['Cannot find', 'Done'];
  if (g === 'needs') return ['Needs number', 'NewNumber'];
  if (!c.tag) return [c.dials ? 'Retry' : 'Fresh', c.dials ? 'Retry' : 'Fresh'];
  const k = tagKind(c.tag);
  return [tagShort(c.tag), k === 'callback' ? 'Callback' : k === 'noshow' || k === 'bad' || k === 'dnc' ? 'NoShow' : k === 'sold' ? 'Sold'
    : k === 'scheduled' || k === 'calledInto' ? 'Confirm' : 'Done'];
};
/** The status picker's name for a contact: its pill, with every pause/rest date folded into one. */
const statusKey = (c: Contact) => (groupOf(c) === 'held' ? 'Paused' : pillFor(c)[0]);
const fieldsOf = (c: Contact) => editFieldsOf(c, TZ);
/** Which form field a table column edits, for double-click (George, 2026-12-04). */
const COL_FIELD: Record<string, keyof EditFields> = { name: 'first', phone: 'phone', backup: 'backup', list: 'list', loc: 'city', company: 'company',
  status: 'status', dials: 'dials', last: 'dials', next: 'next', added: 'added', note: 'notes' };
let idSeq = 0;
const newId = () => `c-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;

export function ContactsPage(props: Parameters<typeof ContactsWorkspace>[0]) {
  return <ContactsWorkspace key={props.d.agent} {...props} />;
}

function ContactsWorkspace({ addRequested, onRequested, d, onDial, onCall, onText, agentName = 'agent', allAgents, onMove, onMail, whose, onOpenPos }: { d: D; onDial: (id: string) => void; /** open a POS household on the POS page */ onOpenPos?: (id: string) => void; onCall?: (id: string) => void; onText?: (id: string) => void; agentName?: string; onMail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void;
  addRequested?:boolean; onRequested?:()=>void;
  /** admin only: imports also check every other agent's contacts */ allAgents?: { id: string; name: string }[];
  /** admin only: move the ticked contacts to another agent (George, 2026-11-27) */ onMove?: (ids: string[]) => void;
  /** admin only: whose contacts these are, and switch to another agent's without leaving Contacts (George, 2026-12-20) */
  whose?: { id: string; agents: { id: string; name: string }[]; onPick: (id: string) => void } }) {
  const contacts = d.contacts;
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [group, setGroup] = useState<Group>('all');
  // New layouts on trial (George, 2026-12-10); admin only while he decides
  // George 2026-12-10: Record view is the Contacts layout for everyone (the trial switch is gone)
  const layout = 'record' as Layout;
  const next = layout !== 'current';
  const [view, setView] = useState<View>('active');
  const display = useContactDisplay(d.agent, view);
  const [guide, setGuide] = useState(false);
  const [signal,setSignal]=useState<Signal|null>(null);
  const [moreViews, setMoreViews] = useState(false);
  const [rail,setRail]=useState(true);
  const [showStats,setStats]=useState(true);
  const [wide, setWide] = useState(false);
  const [board, setBoard] = useState(false);
  const onToday = useMemo(() => new Set(d.today.filter(r => !r.done).map(r => r.contact.id)), [d.today]);
  const lost = useMemo(() => lostDeals(d), [d.contacts, d.noSales, d.sales, d.now]); // eslint-disable-line react-hooks/exhaustive-deps
  // best time to call (George, 2026-12-10): the hour they picked up before, else the agent's best pick-up hour in their time
  const rates = useMemo(() => pickupByLocalHour(d.log, id => d.byId.get(id)?.zone), [d.log, d.byId]);
  const reached = useMemo(() => lastReached(d.log), [d.log]);
  const bestOf = useCallback((x: Contact) => bestTime(x, reached.get(x.id), rates), [reached, rates]);
  const isGood = useCallback((x: Contact) => goodNow(x, bestOf(x), d.now), [bestOf, d.now]);
  const good = useMemo(() => new Set(d.contacts.filter(x => dialable(x, d.now) && isGood(x)).map(x => x.id)), [d.contacts, d.now, isGood]);
  const clients = useMemo(() => new Set(d.sales.map(s => s.contactId)), [d.sales]);
  const past = useMemo(() => new Set([...clients, ...d.noSales.map(s => s.contactId)]), [clients, d.noSales]);
  const vctx = useMemo(() => ({ onToday, lost, now: d.now, good, clients, past }), [onToday, lost, d.now, good, clients, past]);
  const lostIds = useMemo(() => new Set(lost.keys()), [lost]);
  const [st, setSt] = useState('');
  const saved = useSavedFilters();
  const [saveAs, setSaveAs] = useState<string | null>(null);
  const [list, setList] = useState('');   // one list, or several joined by a line break (George, 2026-12-19)
  const listSet = useMemo(() => (list ? new Set(list.split('\n')) : null), [list]);
  // the status picker (George, 2026-12-19: Fresh, Retry, Do not call… several at once), joined by line breaks
  const [stat, setStat] = useState('');
  const statSet = useMemo(() => (stat ? new Set(stat.split('\n')) : null), [stat]);
  // several states at once (George, 2026-12-19), kept as "TX,FL" so saved filters still work
  const stSet = useMemo(() => (st ? new Set(st.split(',')) : null), [st]);
  const inList = useCallback((c: Contact) => !listSet || listSet.has(c.list), [listSet]);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [sel, setSel] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ field: keyof EditFields; n: number } | null>(null);
  const editCell = (id: string, col: string) => { setSel(id); setFocus(f => ({ field: COL_FIELD[col] ?? 'first', n: (f?.n ?? 0) + 1 })); };
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<null | 'add' | 'import' | 'delete' | 'hcphotos' | 'dial'>(null);
  useEffect(()=>{
    if (addRequested) {setDialog('add');onRequested?.();}
  },[addRequested,onRequested]);
  // Pick many (tick, or drag rows onto "Paused") and pause or rest them (George, 2026-12-05)
  const [holdAsk, setHoldAsk] = useState<string[] | null>(null);
  const [libIds, setLibIds] = useState<string[] | null>(null);   // George 2026-12-08: move ticked contacts back to the library
  const [dropOver, setDropOver] = useState(false);
  const DRAG = 'application/x-dispatch-hold';
  const dragIds = (id: string) => (picked.has(id) ? visiblePicked : [id]);
  const holdNow = (kind: 'pause' | 'rest') => { if (!holdAsk) return; d.holdMany(holdAsk, kind); setHoldAsk(null); setPicked(new Set()); };

  // Hardcards apart from the trucker contacts, each on its own tab (George, 2026-12-05); remembered in this browser
  const hasHc = useMemo(() => d.contacts.some(c => c.list === 'Hardcards'), [d.contacts]);
  // POS policyholders get their own section too (George, 2026-12-21)
  const hasPos = useMemo(() => d.contacts.some(c => c.list === 'POS'), [d.contacts]);
  const [deck, setDeck0] = useState<'truckers' | 'hardcards' | 'pos' | 'all'>('all');
  useEffect(() => { try { const v = localStorage.getItem('dispatch-contacts-deck'); if (v === 'truckers' || v === 'hardcards' || v === 'pos' || v === 'all') setDeck0(v); } catch { /* no storage */ } }, []);
  const setDeck = (v: typeof deck) => { setDeck0(v); setList(''); try { localStorage.setItem('dispatch-contacts-deck', v); } catch { /* no storage */ } };
  const inDeck = useCallback((c: Contact) => (!hasHc && !hasPos) || deck === 'all' || (deck === 'hardcards' ? c.list === 'Hardcards' : deck === 'pos' ? c.list === 'POS' : c.list !== 'Hardcards' && c.list !== 'POS'), [hasHc, hasPos, deck]);
  // POS policyholders (George, 2026-12-21) have their own page; they count under All here, not Truckers
  const deckCount = useMemo(() => ({ hardcards: d.contacts.filter(c => c.list === 'Hardcards').length, pos: d.contacts.filter(c => c.list === 'POS').length, all: d.contacts.length }), [d.contacts]);
  const scoped=useMemo(()=>contacts.filter(c=>inDeck(c)&&inList(c)),[contacts,inDeck,inList]);
  const flags=useMemo(()=>contactSignals(contacts,d.log,d.now,d.cfg.callHours),[contacts,d.log,d.now,d.cfg.callHours]);
  const signalCounts=useMemo(()=>{
    const counts={duplicate:0,fatigue:0,idle:0,quality:0,quiet:0};
    for(const x of scoped)for(const flag of flags.get(x.id)??[])counts[flag]++;
    return counts;
  },[scoped,flags]);
  const lists = useMemo(() => [...new Set(d.contacts.filter(inDeck).map(c => c.list))].sort(), [d.contacts, inDeck]);
  const listOptions = useMemo(() => {
    const totals = new Map<string, { total: number; missing: number }>();
    for (const x of contacts) if (inDeck(x)) {
      const count = totals.get(x.list) ?? { total: 0, missing: 0 };
      count.total++;
      if (!x.phone) count.missing++;
      totals.set(x.list, count);
    }
    return lists.map(l => {
      const count = totals.get(l)!;
      return [l, l + ' (' + count.total + ')' + (count.missing ? ' · ' + count.missing + ' need a number' : '')] as const;
    });
  }, [contacts, inDeck, lists]);
  const states = useMemo(() => [...new Set(d.contacts.filter(inDeck).map(c => (c.state || '').toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x)))].sort(), [d.contacts, inDeck]);
  // each state with how many contacts it has in the view and list picked now
  const stateOpts = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of d.contacts) if ((!signal || flags.get(c.id)?.includes(signal)) && inDeck(c) && inList(c) && (next ? (layout === 'record' && board) || inView(view, c, vctx) : (group === 'all' || groupOf(c) === group))) {
      const s = (c.state || '').toUpperCase(); n.set(s, (n.get(s) ?? 0) + 1);
    }
    return states.map(x => [x, `${x} (${n.get(x) ?? 0})`] as const);
  }, [states, d.contacts, inDeck, list, next, layout, board, view, vctx, group, signal, flags]);
  const statOpts = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of d.contacts) if ((!signal || flags.get(c.id)?.includes(signal)) && inDeck(c) && inList(c) && (!stSet || stSet.has((c.state || '').toUpperCase())) && (next ? (layout === 'record' && board) || inView(view, c, vctx) : (group === 'all' || groupOf(c) === group))) {
      const k = statusKey(c); n.set(k, (n.get(k) ?? 0) + 1);
    }
    for (const k of statSet ?? []) if (!n.has(k)) n.set(k, 0);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => [k, `${k} (${v})`] as const);
  }, [d.contacts, inDeck, inList, stSet, statSet, next, layout, board, view, vctx, group, signal, flags]);
  const counts = useMemo(() => {
    const m = Object.fromEntries(GROUPS.map(([g]) => [g, 0])) as Record<Group, number>;
    for (const c of d.contacts) if (inDeck(c) && inList(c)) { m.all++; m[groupOf(c)]++; }
    return m;
  }, [d.contacts, list, inDeck]);
  const vcount = useMemo(() => { const m = {} as Record<View, number>; for (const [v] of ALL_VIEWS) m[v] = 0;
    for (const c of d.contacts) if (inDeck(c) && inList(c)) for (const [v] of ALL_VIEWS) if (inView(v, c, vctx)) m[v]++; return m; }, [d.contacts, list, vctx, inDeck]);
  // Smart search (George, 2026-12-12): any words in any field, last 4 digits, best matches first; typing never waits on the list
  const qLate = useDeferredValue(q);
  // plain English too: "under 30", "callbacks in central", "5+ dials" (George, 2026-12-18)
  const found = useMemo(() => (qLate.trim() ? searchContacts(d.contacts, qLate, d.now) : null), [d.contacts, qLate]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => {
    const out = d.contacts.filter(c => (!signal || flags.get(c.id)?.includes(signal)) && (!found || found.score.has(c)) && inDeck(c) && inList(c) && (!stSet || stSet.has((c.state || '').toUpperCase())) && (!statSet || statSet.has(statusKey(c)))
      && (next ? (layout === 'record' && board) || inView(view, c, vctx) : (group === 'all' || groupOf(c) === group)));
    return found ? out.sort((a, b) => (found.score.get(b) ?? 0) - (found.score.get(a) ?? 0) || (b.lastDialed ?? 0) - (a.lastDialed ?? 0))
      : out.sort((a, b) => a.list.localeCompare(b.list) || a.seq - b.seq);
  }, [signal, flags, d.contacts, list, group, found, inDeck, next, view, vctx, layout, board, stSet, statSet]);
  const { sorted, sort, th, setSort } = useSort<Contact>(filtered, {
    name: c => `${c.last} ${c.first}`, phone: c => c.phone, backup: c => c.backup, list: c => c.list, loc: c => `${c.state} ${c.city}`, st: c => (c.state || '').toUpperCase(),
    company: c => c.company, status: c => pillFor(c)[0], dials: c => c.dials, last: c => c.lastDialed, next: c => c.callAt, added: c => c.addedAt ?? null,
    note: c => notesNewestFirst(c.notes)[0]?.replace(/^\d{1,2}\/\d{1,2}:\s*/, '') ?? '' });
  // while searching, best matches first, until a column header is clicked
  const [sortAtSearch, setSortAtSearch] = useState<typeof sort | undefined>(undefined);
  useEffect(() => setSortAtSearch(found ? sort : undefined), [!!found]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = found && sort === sortAtSearch ? filtered : sorted;
  useEffect(() => setShown(PAGE), [group, list, qLate, deck, view, st, stat, signal]);
  const pickOrder = useMemo(() => rows.slice(0, shown).map(c => c.id), [rows, shown]);
  const pick = useRangePick(setPicked, pickOrder);
  const bOrder = useMemo(() => (layout === 'record' && board ? boardOrder(rows, lost) : []), [layout, board, rows, lost]);
  const boardPick = useRangePick(setPicked, bOrder);
  // the dialing list drop zone (George, 2026-12-10): drag ticked rows or picked board cards in, then Start dialing
  const [tray, setTray] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [trayOver, setTrayOver] = useState(false);
  useEffect(() => { const on = () => setDragging(true), off = () => { setDragging(false); setTrayOver(false); };
    window.addEventListener('dragstart', on); window.addEventListener('dragend', off); window.addEventListener('drop', off);
    return () => { window.removeEventListener('dragstart', on); window.removeEventListener('dragend', off); window.removeEventListener('drop', off); }; }, []);
  const toTray = (ids: string[]) => {
    const ok = ids.filter(id => { const x = d.byId.get(id); return !!x && dialable(x, d.now); });
    const add = ok.filter(id => !tray.includes(id));
    setTray(t => [...t, ...add.filter(id => !t.includes(id))]); setPicked(new Set());
    const skipped = ids.length - ok.length;
    d.say(`${add.length} added to the dialing list${skipped ? ` · ${skipped} left out (no number, paused, booked, sold or do not call)` : ''}.`);
  };
  useEffect(() => { const have = new Set(d.contacts.map(c => c.id)); setPicked(p => { const n = new Set([...p].filter(id => have.has(id))); return n.size === p.size ? p : n; }); }, [d.contacts]);

  const c = sel ? contacts.find(x => x.id === sel) : undefined;
  const inspector = useRef<HTMLElement>(null);
  const origin = useRef<HTMLTableRowElement | null>(null);
  useEffect(() => {
    if (sel && window.matchMedia?.('(max-width:1120px)').matches) {
      inspector.current?.scrollIntoView({block:'start'});
      inspector.current?.focus({preventScroll:true});
    }
  }, [sel]);
  const visibleIds = board ? bOrder : pickOrder;
  const visiblePicked = visibleIds.filter(id => picked.has(id));
  const eligible = visiblePicked.filter(id => dialable(d.byId.get(id)!, d.now));   // lost deals too (George, 2026-12-21)
  const outside = picked.size - visiblePicked.length;
  useEffect(() => {
    const have = new Set(contacts.map(x => x.id));
    setTray(t => t.every(id => have.has(id)) ? t : t.filter(id => have.has(id)));
  }, [contacts]);
  const exportCsv = () => saveText('contacts.csv', toCsv([
    ['List', 'First', 'Last', 'Phone', 'Backup', 'Job', 'Company', 'City', 'State', 'Zone', 'Tag', 'Dials', 'Last dialed', 'Call at', 'Status', 'LinkedIn', 'Qualifiers', 'Notes'],
    ...rows.map(c => [c.list, c.first, c.last, c.phone, c.backup, c.job, c.company, c.city, c.state, c.zone, c.tag, c.dials,
      c.lastDialed ? mdTime(c.lastDialed, TZ) : '', c.callAt ? mdTime(c.callAt, TZ) : '', c.status, c.linkedin, (c.quals ?? []).join('; '), c.notes]),
  ]));

  const badAt = useMemo(() => (view === 'bad' ? badDates(d.log) : null), [view, d.log]);
  const rowActs = (x: Contact) => (
    <td className="ract" onClick={e => e.stopPropagation()}>
      {view === 'bad' && !x.pos ? <button className="btn sm" onClick={()=>setSel(x.id)}>Add number</button> : isHeld(x,d.now) || tagKind(x.tag) === 'bad' || optedOut(x) ? <button className="btn sm" onClick={()=>setSel(x.id)}>Review</button> : <>
      {x.phone || x.backup ? <button className="btn sm callgo" onClick={() => (onCall ? onCall(x.id) : onDial(x.id))}>Call</button>
        : <button className="btn sm" onClick={() => setSel(x.id)}>Add number</button>}
      {!onToday.has(x.id) && <button className="btn sm" onClick={() => d.pin(x.id)} title="Add to today's list">+ Today</button>}</>}
    </td>);

  // each row opens in place for more info and actions, whatever its status (George, 2026-12-20)
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chooseView=(v:View, flag:Signal|null=null)=>{
    setView(v);setBoard(false);setSignal(flag);setSel(null);setSort(null);setShown(PAGE);
    setWide(false);
  };
  const clearFilters = () => {
    setQ(''); setStat(''); setSt(''); setList(''); setSignal(null);
  };
  const chips = [
    ...(signal ? [{label: signals[signal], remove: () => setSignal(null)}] : []),
    ...(q ? [{label: 'Search · ' + q, remove: () => setQ('')}] : []),
    ...([['List',list,'\n',setList],['Status',stat,'\n',setStat],['State',st,',',setSt]] as const)
      .flatMap(([name,value,sep,set]) => value ? value.split(sep).map(item => ({
        label: name + ' · ' + item,
        remove: () => set(value.split(sep).filter(v => v !== item).join(sep))
      })) : [])
  ];
  const meetingDays = useMemo(() => {
    const start = startOfDay(d.now, TZ), tomorrow = addDays(start, 1, TZ), end = addDays(start, 2, TZ);
    let todayCount = 0, tomorrowCount = 0;
    for (const x of scoped) {
      if (x.callAt == null || x.callAt < start || x.callAt >= end || !inView('appt', x, vctx)) continue;
      if (x.callAt < tomorrow) todayCount++;
      else tomorrowCount++;
    }
    return { todayCount, tomorrowCount };
  }, [d.now, scoped, vctx]);
  const empty = (
    <div className="ctEmpty">
      {chips.length ? 'No contacts match these filters.' : 'No contacts in this view.'}
      <button className="linkish" onClick={chips.length ? clearFilters : () => chooseView('all')}>
        {chips.length ? 'Clear filters' : 'Show all records'}
      </button>
    </div>
  );
  const sortState = (key: string) => {
    if (!sort || sort.key !== key || (found && sort === sortAtSearch)) return undefined;
    return sort.dir === 1 ? 'ascending' as const : 'descending' as const;
  };
  const compact = (
    <table className={`qt compact ctTable ct-${display.size}`}>
      <thead><tr>
        <th className="pickc"><input type="checkbox" aria-label="Pick every contact shown" ref={node=>{if(node)node.indeterminate=visiblePicked.length>0&&visiblePicked.length<pickOrder.length;}} checked={!!pickOrder.length && pickOrder.every(id => picked.has(id))}
          onChange={e => setPicked(x => { const n = new Set(x); for (const id of pickOrder) { if (e.target.checked) n.add(id); else n.delete(id); } return n; })} /></th>
        <th className="ctName" aria-sort={sortState('name')}>{/* pinned identity */}<button className="linkish" onClick={() => setSort({key:'name',dir:sort?.key==='name'&&sort.dir===1?-1:1})}>Contact {sort?.key==='name'?(sort.dir===1?'↑':'↓'):''}</button></th>
        {display.columns.map(k => {
          const title = k === 'next' && view === 'missed' ? 'Missed meeting' : display.fields[k];
          const sortable = !['step','reason','local','confirm','tries','at','signals','best','age','badnum','badat','using','linkedin','dncat','dncfix'].includes(k);
          const width = display.widths?.[k];
          return <th key={k} aria-sort={sortState(k)} style={width ? {minWidth:width,width,maxWidth:width} : undefined}>
            {sortable ? <button className="linkish" onClick={()=>setSort(sort?.key===k ? (sort.dir===1?{key:k,dir:-1}:null) : {key:k,dir:1})}>{title}{sort?.key===k?(sort.dir===1?' ↑':' ↓'):''}</button> : title}
            <span className="ctGrip" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.dataset.start=String(e.currentTarget.parentElement!.offsetWidth-e.clientX);}}
              onPointerMove={e=>{
                const grip=e.currentTarget;
                if (!grip.hasPointerCapture(e.pointerId)) return;
                const width=Math.min(520,Math.max(68,Number(grip.dataset.start)+e.clientX));
                grip.style.transform='translateX('+(width-grip.parentElement!.offsetWidth)+'px)';
              }}
              onLostPointerCapture={e=>{e.currentTarget.style.transform='';}}
              onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))display.resize(k, Number(e.currentTarget.dataset.start)+e.clientX);}}
              title="Drag to resize. Double-click to fit."
              onDoubleClick={e=>{
                const th=e.currentTarget.parentElement as HTMLTableCellElement;
                const cells=Array.from(th.closest('table')!.rows).map(row=>row.cells[th.cellIndex]).filter(Boolean);
                display.resize(k,Math.max(...cells.map(cell=>cell.scrollWidth))+4);
              }}/>
          </th>;
        })}<th aria-label="Actions"/>
      </tr></thead>
      <tbody>
        {rows.slice(0, shown).map(x => { const [label, cls] = pillFor(x), l = lost.get(x.id), t = lastTexted(x.notes), isOpen = open.has(x.id);
          return (<Fragment key={x.id}>
            <tr className={`${x.id === sel ? 'cur' : ''}${isOpen ? ' xopen' : ''} draggable`} tabIndex={0} onClick={e => { origin.current=e.currentTarget; setSel(x.id); }} draggable
                onDragStart={e => { e.dataTransfer.setData(DRAG, dragIds(x.id).join(',')); e.dataTransfer.effectAllowed = 'move'; }}
                onContextMenu={e => { e.preventDefault(); setSel(x.id); setMenu({ id: x.id, x: e.clientX, y: e.clientY }); }}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); origin.current=e.currentTarget; setSel(x.id); } }}>
              <td className="pickc" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Pick ${x.first} ${x.last}`} checked={picked.has(x.id)} onChange={e => pick(x.id, e.target.checked, e)} /></td>
              <td className="cname"><button className="xbtn" aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Open'} ${x.first} ${x.last}`} title={isOpen ? 'Close' : 'More info and actions'}
                onClick={e => { e.stopPropagation(); toggle(x.id); }}>{isOpen ? '▾' : '▸'}</button><b>{x.first} {x.last}</b>{!!flags.get(x.id)?.length && <span className="ctFlag" title={flags.get(x.id)!.map(f=>signals[f]).join(' · ')}>{signals[flags.get(x.id)![0]]}</span>}{x.spouse?.first && <span className="muted"> + {x.spouse.first}</span>}{t && <span className="pill Texted">Texted {t}</span>}
                <small>{[x.company, [x.city, x.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}{x.phone ? ` · ${x.phone}` : ''}</small></td>
              {display.columns.map(k=>{
                const stamp=x.callAt;
                const note=(k === "note" ? notesNewestFirst(x.notes)[0] : "") ?? '';
                const value = () => {
                  switch(k){
                    case 'badnum': return badToFind(x).map(n => fmtPhone(n)).join(', ');
                    case 'badat': {const at=Math.max(0,...badToFind(x).map(n=>badAt?.get(`${x.id}|${n}`)??0));return at?md(at,TZ):null;}
                    case 'using': return inUse(x);
                    case 'linkedin': return /^https:\/\//.test(x.linkedin) ? <a href={x.linkedin} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()}>Open</a> : null;
                    case 'dncat': {const at=dncSince(x);return at?mdTime(at,TZ):null;}
                    case 'dncfix': return inDncHold(x,d.now) ? mdTime(x.dncMark!.at+DNC_HOLD_MS,TZ) : 'Only George';
                    case 'best': {const best=bestOf(x);return best?<span title={best.why}>{best.label}</span>:'Insufficient data';}
                    case 'age': return x.addedAt ? Math.max(0,Math.floor((d.now-x.addedAt)/86400000))+'d' : null;
                    case 'signals': return (flags.get(x.id)??[]).map(f=>signals[f]).join(' · ');
                    case 'st': return x.state?.toUpperCase();
                    case 'status': return <span className={`pill ${cls}`}>{label}</span>;
                    case 'step': return nextStep(x,l,d.now);
                    case 'last': return x.lastDialed ? <span title={mdTime(x.lastDialed,TZ)}>{md(x.lastDialed,TZ)}</span> : null;
                    case 'added': return x.addedAt ? md(x.addedAt,TZ) : null;
                    case 'dials': return x.dials;
                    case 'note': return <span title={note}>{note.replace(/^\d{1,2}\/\d{1,2}:\s*/, '')}</span>;
                    case 'at': return l ? md(l.at,TZ) : null;
                    case 'reason': return l && [...l.objections,l.reason].filter(Boolean).join(' · ');
                    case 'next': return stamp ? mdTime(stamp,TZ) : null;
                    case 'local': return stamp && x.zone && x.zone!=='?' ? mdTime(stamp,contactTz(x))+' '+x.zone : null;
                    case 'confirm': return tagKind(x.tag)==='calledInto'?'Needs result': x.confirmedAt && x.confirmedAt>=startOfDay(d.now,TZ)?<span className="pill Sold">Confirmed</span>:'Pending';
                    case 'tries': return view==='missed'? x.noShowTries : (x.followUpTries??0)+' / '+d.cfg.followUpTries;
                    default: return x[k];
                  }
                };
                const width=display.widths?.[k];
                const content=value();
                return <td key={k} className={k==='note'||k==='reason'?'note muted':''} style={width?{minWidth:width,width,maxWidth:width}:undefined}>{content==null||content===''?'—':content}</td>;
              })}
              {rowActs(x)}
            </tr>
            {isOpen && <tr className="xrow"><td colSpan={display.columns.length+3}><RowMore c={x} d={d} pill={[label, cls]} next={nextStep(x, l, d.now)} onToday={onToday.has(x.id)}
              onDial={onDial} onCall={onCall} onText={onText} onMail={onMail} onFull={() => setSel(x.id)} onMove={onMove ? () => onMove([x.id]) : undefined}
              onLibrary={() => setLibIds([x.id])} /></td></tr>}
          </Fragment>);
        })}
        {!rows.length && <tr><td colSpan={display.columns.length+3} className="emptyrow">{empty}</td></tr>}
      </tbody>
    </table>);

  return (
    <>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">{d.contacts.length} contacts · {lists.length} lists</div>
          <h1>Contacts</h1>
          <div className="ctSwitch">
            <button className="linkish" aria-pressed={rail} onClick={()=>setRail(!rail)}>{rail?'Compact navigation':'Show sidebar'}</button>
            <button className="linkish" aria-pressed={showStats} onClick={()=>setStats(!showStats)}>{showStats?'Hide overview':'Show overview'}</button>
          </div>
        </div>
        {showStats && <ContactInsights meetingDays={meetingDays} counts={vcount} contacts={scoped} now={d.now} log={d.log} pick={v=>chooseView(v)}/>}
      </section>

      <main className={`work${c ? '' : ' ctBrowse'}${next ? ' nxl' : ''}${next && c ? ` nx ${layout}${wide ? ' wide' : ''}` : ''}`}>
        <div className={rail?'leftcol ctLayout':'leftcol ctLayout ctFlat'}>
<div className="panel ctRail"><nav className="views2" aria-label="Smart views" data-expanded={moreViews}>
              <button className="ctMore" aria-expanded={moreViews} onClick={()=>setMoreViews(!moreViews)}>{moreViews?'Fewer views':'More views'}</button>
              <span className="eyebrow">My pipeline</span>
              {VIEWS.map(([v, label]) => <Fragment key={v}>{v==='lost' && <span className="eyebrow">Book &amp; history</span>}<button data-extra={!['active','fresh','working','now','callback','follow','appt'].includes(v)} className={!signal && view === v ? 'on' : ''} style={{ '--c': VIEW_COLOR[v] } as React.CSSProperties} aria-pressed={!signal && view === v} onClick={() => chooseView(v)}
                {...(v === 'held' ? { onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) e.preventDefault(); },
                  onDrop: (e: React.DragEvent) => { const ids = e.dataTransfer.getData(DRAG).split(',').filter(id => d.byId.has(id)); if (ids.length) { e.preventDefault(); setHoldAsk(ids); } } } : {})}>
                {label} <b> {vcount[v].toLocaleString('en-US')}</b></button></Fragment>)}
              <span className="eyebrow">Review</span>
              {REVIEW_VIEWS.map(([v, label]) => <button key={v} data-extra="true" className={!signal && view === v ? 'on' : ''} style={{ '--c': VIEW_COLOR[v] } as React.CSSProperties} aria-pressed={!signal && view === v} onClick={() => chooseView(v)}>{label} <b>{vcount[v].toLocaleString('en-US')}</b></button>)}
              {(Object.keys(signals) as Signal[]).map(f=><button data-extra="true" key={f} className={signal===f?'on':''} aria-pressed={signal===f} onClick={()=>chooseView('all',f)}>{signals[f]} <b>{signalCounts[f]}</b></button>)}
              {layout === 'record' && <span className="seg bsw"><button className={!board ? 'on' : ''} onClick={() => setBoard(false)}>List</button><button className={board ? 'on' : ''} onClick={() => {chooseView('all');setBoard(true);}}>Board</button></span>}
            </nav></div>
          <section className="panel queue">
            {(hasHc || hasPos || whose) && <div className="toolbar">
              {whose && <label className="whose"><span>Contacts of</span><select aria-label="Whose contacts" value={whose.id} onChange={e => { setPicked(new Set()); setSel(null); whose.onPick(e.target.value); }}>
                {whose.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
              {(hasHc || hasPos) && <div className="seg deck2" role="tablist" aria-label="Which contacts">
                {([['truckers', 'Truckers', deckCount.all - deckCount.hardcards - deckCount.pos], ['hardcards', 'Hardcards', deckCount.hardcards], ['pos', 'POS', deckCount.pos], ['all', 'All', deckCount.all]] as const)
                  .filter(([k]) => (k !== 'hardcards' || hasHc) && (k !== 'pos' || hasPos)).map(([k, label, n]) =>
                  <button key={k} role="tab" aria-selected={deck === k} className={deck === k ? 'on' : ''} onClick={() => setDeck(k)}>{label} <span className="n">{n.toLocaleString('en-US')}</span></button>)}
              </div>}
            </div>}
            {next ? null : <div className="toolbar">
              <div className="tabs" role="tablist">
                {GROUPS.map(([g, label]) => (
                  <button key={g} role="tab" aria-selected={group === g} className={`${group === g ? 'on' : ''} ${g === 'held' && dropOver ? 'dropover' : ''}`} onClick={() => setGroup(g)}
                    {...(g === 'held' ? { title: 'Drag contacts here to pause or rest them',
                      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOver(true); } },
                      onDragLeave: () => setDropOver(false),
                      onDrop: (e: React.DragEvent) => { setDropOver(false); const ids = e.dataTransfer.getData(DRAG).split(',').filter(id => d.byId.has(id)); if (ids.length) { e.preventDefault(); setHoldAsk(ids); } } } : {})}>{label} <span>{counts[g]}</span></button>
                ))}
              </div>
            </div>}
            <div className="toolbar sub">
              <div className="filters">

                <input className="filter" aria-label="Search contacts" placeholder="Search contacts…" title="Try a name, last four digits, under 30, or callbacks in central" value={q} onChange={e => setQ(e.target.value)} />
                {found?.close && <span className="muted small" title="Nothing matched every word, so these are the closest">Close matches</span>}
                {!!found?.understood.length && <span className="small searchhow" title="Dispatch read these from your search">{found.understood.map(u => <span key={u} className="chip">{u}</span>)} <b>{found.total}</b>{found.ageKnown != null && <span title="Age comes from a birthday or age in the notes">&nbsp;of {found.ageKnown.toLocaleString()} with an age on file</span>}</span>}
                <MultiPick options={statOpts} value={stat ? stat.split('\n') : []} onChange={v => setStat(v.join('\n'))} any="All statuses" none="No contacts" />
                <MultiPick options={listOptions} value={list ? list.split('\n') : []} onChange={v => setList(v.join('\n'))} any="All lists" none="No lists" />
                <MultiPick options={stateOpts} value={st ? st.split(',') : []} onChange={v => setSt(v.join(','))} any="All states" none="No states" />
                {saveAs == null ? <button className="linkish" onClick={() => setSaveAs('')} title="Save this view, review flag, list, status, state and search">Save filter</button>
                  : <span className="savef"><input autoFocus aria-label="Filter name" placeholder="Name it, press Enter" value={saveAs} onChange={e => setSaveAs(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Escape') setSaveAs(null); if (e.key === 'Enter' && saveAs.trim()) { const filter = { name: saveAs.trim(), view: next ? view : group, list, q, state: st, deck, status: stat, review: signal }; saved.put(filter); setSaveAs(null); d.say('Filter saved.'); } }} />
                    <button className="linkish" onClick={() => setSaveAs(null)}>Cancel</button></span>}
              </div>
              {saved.all.length > 0 && <div className="savedf"><span className="muted">Saved filters:</span>{saved.all.map(f =>
                <span key={f.name} className="chip"><button className="linkish" onClick={() => { const review = 'review' in f && typeof f.review === 'string' && Object.hasOwn(signals, f.review) ? f.review as Signal : null;
                  if (next) chooseView(ALL_VIEWS.some(([v]) => v === f.view) ? f.view as View : 'all', review);
                  else setGroup(f.view as Group);
                  setList(f.list); setQ(f.q); setSt(f.state); setStat(f.status ?? '');
                  if (f.deck === 'truckers' || f.deck === 'hardcards' || f.deck === 'pos' || f.deck === 'all') setDeck0(f.deck); }}>{f.name}</button>
                  <button className="bkx" aria-label={`Delete saved filter ${f.name}`} onClick={() => saved.del(f.name)}>✕</button></span>)}</div>}
              {!!chips.length && <div className="ctChips">
                <strong role="status">{rows.length.toLocaleString()} of {counts.all.toLocaleString()} in selected lists</strong>
                {chips.map(chip=><button key={chip.label} className="chip" title={chip.label} aria-label={'Remove '+chip.label} onClick={chip.remove}><span>{chip.label}</span> ×</button>)}
                <button className="linkish" onClick={clearFilters}>Clear all</button>
              </div>}
              {picked.size > 0 && <div className="ctScope" role="status">{picked.size} selected · {visiblePicked.length} shown
                {outside > 0 && <><b>{outside} outside this view</b><button className="btn sm" onClick={() => setPicked(new Set(visiblePicked))}>Keep only shown</button></>}
              </div>}
              <div className="tbtns">
                {!board && display.control}
                <button className="btn" onClick={() => setGuide(true)}>Contacts guide</button>
                <button className="btn primary" onClick={() => setDialog('add')}>Add contact</button>
                <button className="btn" onClick={() => setDialog('import')}>Import</button>
                {d.contacts.some(c => c.list === 'Hardcards') && <button className="btn" onClick={() => setDialog('hcphotos')} title="Upload photos of hardcards; matched to contacts by file name">Hardcard photos</button>}
                <button className="btn" onClick={exportCsv}>Export CSV</button>
                <button className="btn" onClick={() => setDialog('dial')} title="Mix groups (Texas callbacks 3+, Florida no-shows, fresh Tennessee…) into one list Today dials">Dialing list</button>
                {picked.size > 0 && <button className="btn" onClick={() => { const ids = eligible;
                  if (!ids.length) { d.say('None of the ticked contacts can be dialed.'); return; } d.startList(`${ids.length} picked`, ids); setPicked(new Set()); onDial(ids[0]); }}
                  title="Today dials just the ticked contacts, in this order, until you end the list">Dial eligible {eligible.length}</button>}
                {picked.size > 0 && <button className="btn" onClick={() => { for (const id of eligible) d.pin(id); setPicked(new Set()); }} title="Put the ticked contacts on today's list, after the others added by hand">Add {eligible.length} to Today</button>}
                {picked.size > 0 && <button className="btn" disabled={outside > 0} onClick={() => setLibIds([...picked])} title="Take the ticked contacts off this list and back to the contact library, notes and all">Back to library {picked.size}</button>}
                {picked.size > 0 && <button className="btn" disabled={outside > 0} onClick={() => setHoldAsk([...picked])} title="Pause or rest the ticked contacts (or drag them onto Paused)">Pause or rest {picked.size}</button>}
                {onMove && <button className="btn" disabled={!picked.size || outside > 0} onClick={() => onMove([...picked])}
                  title="Tick contacts (shift-click picks a range), then move them to another agent">{picked.size ? `Move ${picked.size} to another agent` : 'Move to another agent'}</button>}
                {picked.size > 0 && <button className="linkish" onClick={() => setPicked(new Set())}>Clear</button>}
              </div>
            </div>
            <div className={`dldock${dragging ? ' hot' : ''}${trayOver ? ' over' : ''}`} aria-label="Dialing list drop zone"
              onDragOver={e => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setTrayOver(true); } }}
              onDragLeave={() => setTrayOver(false)}
              onDrop={e => { const ids = e.dataTransfer.getData(DRAG).split(',').filter(Boolean); setTrayOver(false); if (ids.length) { e.preventDefault(); toTray(ids); } }}>
              <span><b>Dialing list</b> {tray.length ? `· ${tray.length} contact${tray.length === 1 ? '' : 's'}` : <span className="muted">· drag contacts here. Tick rows, or Shift/Ctrl-click cards on the board, then drag them in.</span>}</span>
              {tray.length > 0 && <span className="tbtns">
                <details className="dlpeek"><summary>See list</summary><div>{tray.map((id, i) => { const x = d.byId.get(id); return x && <span key={id} className="chip">{i + 1}. {x.first} {x.last}
                  <button className="bkx" aria-label={`Take ${x.first} ${x.last} off the list`} onClick={() => setTray(t => t.filter(y => y !== id))}>✕</button></span>; })}</div></details>
                <button className="linkish" onClick={() => setTray([])}>Clear</button>
                <button className="btn primary" onClick={() => { const ids = tray.filter(id => { const x=d.byId.get(id); return x && dialable(x,d.now); }); if (!ids.length) return; d.startList(`My list · ${ids.length}`, ids); setTray([]); onDial(ids[0]); }}>Start dialing {tray.length}</button></span>}
              {picked.size > 0 && <button className="btn" onClick={() => toTray(eligible)}>Add {eligible.length} ticked</button>}
            </div>
            {holdAsk && <div className="toolbar sub holdask" role="alertdialog" aria-label="Pause or rest">
              <span><b>{holdAsk.length} contact{holdAsk.length === 1 ? '' : 's'}</b> to Paused:</span>
              <div className="tbtns">
                <button className="btn" onClick={() => holdNow('pause')} title="Off Today and the automatic list until you resume them">Pause until I resume</button>
                <button className="btn" onClick={() => holdNow('rest')} title="Off your list: back to the contact library to rest for 75 days">Rest 75 days</button>
                <button className="btn" onClick={() => { setLibIds(holdAsk); setHoldAsk(null); }} title="Return to aged inventory with notes and history">Back to the library now</button>
                <button className="linkish" onClick={() => setHoldAsk(null)}>Cancel</button>
              </div>
            </div>}
            {layout === 'record' && board ? <Board rows={rows} lost={lost} sel={sel} onOpen={setSel} now={d.now} picked={new Set(visiblePicked)} onPick={boardPick} dragType={DRAG} /> : <div className="tscroll">
              {next && (layout === 'record' || view === 'lost') ? compact : <table className="qt">
                <thead><tr>
                  <th className="pickc"><input type="checkbox" aria-label="Pick every contact shown" ref={node=>{if(node)node.indeterminate=visiblePicked.length>0&&visiblePicked.length<pickOrder.length;}} checked={!!pickOrder.length && pickOrder.every(id => picked.has(id))}
                    onChange={e => setPicked(x => { const n = new Set(x); for (const id of pickOrder) { if (e.target.checked) n.add(id); else n.delete(id); } return n; })} /></th>
                  {th('name', 'Contact')}{th('phone', 'Phone')}{th('backup', 'Backup')}{th('list', 'List')}{th('loc', 'Location · Zone')}{th('company', 'Company — Role')}
                  {th('status', 'Status')}{th('dials', 'Dials', 'num')}{th('last', 'Last', 'num')}{th('next', 'Next', 'num')}{th('added', 'Date assigned', 'num')}{th('note', 'Notes (newest)')}{next && <th />}
                </tr></thead>
                <tbody>
                  {rows.slice(0, shown).map(x => {
                    const [label, cls] = pillFor(x);
                    return (
                      <tr key={x.id} className={`${x.id === sel ? 'cur' : ''} draggable`} tabIndex={0} onClick={e => { origin.current=e.currentTarget; setSel(x.id); }} draggable
                          onDragStart={e => { e.dataTransfer.setData(DRAG, dragIds(x.id).join(',')); e.dataTransfer.effectAllowed = 'move'; }}
                          onContextMenu={e => { e.preventDefault(); setSel(x.id); setMenu({ id: x.id, x: e.clientX, y: e.clientY }); }}
                          onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); origin.current=e.currentTarget; setSel(x.id); } }}>
                        <td className="pickc" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Pick ${x.first} ${x.last}`} checked={picked.has(x.id)} onChange={e => pick(x.id, e.target.checked, e)} /></td>
                        <td onDoubleClick={() => editCell(x.id, 'name')} className="strong">{x.first} {x.last}{(() => { const t = lastTexted(x.notes); return t ? <span className="pill Texted" title="Texted on this day (Quo or Dispatch)">Texted {t}</span> : null; })()}</td>
                        <td onDoubleClick={() => editCell(x.id, 'phone')} className="tnum">{x.phone || '—'}</td>
                        <td onDoubleClick={() => editCell(x.id, 'backup')} className="tnum muted">{x.backup || '—'}</td>
                        <td onDoubleClick={() => editCell(x.id, 'list')}>{x.list}</td>
                        <td onDoubleClick={() => editCell(x.id, 'loc')}>{x.city}{x.city ? ', ' : ''}{x.state} · {x.zone}</td>
                        <td onDoubleClick={() => editCell(x.id, 'company')}>{x.company}{x.job ? ` — ${x.job}` : ''}</td>
                        <td onDoubleClick={() => editCell(x.id, 'status')}><span className={`pill ${cls}`}>{label}</span></td>
                        <td onDoubleClick={() => editCell(x.id, 'dials')} className="num">{x.dials}</td>
                        <td className="num muted">{x.lastDialed ? md(x.lastDialed, TZ) : '—'}</td>
                        <td onDoubleClick={() => editCell(x.id, 'next')} className="num muted">{x.callAt ? md(x.callAt, TZ) : '—'}</td>
                        <td onDoubleClick={() => editCell(x.id, 'added')} className="num muted" title={x.addedAt ? `Arrived on this Dispatch ${new Date(x.addedAt).toLocaleString('en-US', { timeZone: TZ })}` : 'From before Dispatch kept arrival dates (11/27)'}>{x.addedAt ? md(x.addedAt, TZ) : '—'}</td>
                        <td onDoubleClick={() => editCell(x.id, 'note')} className="note muted">{(notesNewestFirst(x.notes)[0] ?? '').replace(/^(\d{1,2}\/\d{1,2}):\s*/, '$1 ')}</td>
                        {next && rowActs(x)}
                      </tr>
                    );
                  })}
                  {!rows.length && <tr><td colSpan={13} className="emptyrow">No contacts match.</td></tr>}
                </tbody>
              </table>}
            </div>}
            <div className="tfoot">
              <span>{rows.length > PAGE && <ShowCount value={shown} total={rows.length} onChange={setShown} />} Showing {Math.min(shown, rows.length).toLocaleString('en-US')} of {rows.length.toLocaleString('en-US')}</span>
              {rows.length > shown && <button className="linkish" onClick={() => setShown(s => s + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</button>}
            </div>
          </section>
        </div>

        {c && <aside ref={inspector} tabIndex={-1} aria-label="Contact details" className="sidecol">
          {next ? <RecordPanel key={c.id} best={bestOf(c)} agentName={agentName} c={c} d={d} pill={pillFor(c) as [string, string]} lost={lost.get(c.id)} onDial={onDial} onCall={onCall} onText={onText} onMail={onMail} onOpenPos={onOpenPos}
              wide={wide} onWide={() => setWide(w => !w)} onClose={() => {
                setSel(null); setWide(false);
                const row = origin.current;
                if (row?.classList.contains('cur')) requestAnimationFrame(() => row.focus());
                origin.current = null;
              }} onToday={onToday.has(c.id)}
              editor={<Detail formOnly key={c.id} c={c} d={d} focus={focus} lists={lists} onDial={onDial} onCall={onCall} onText={onText} onDelete={() => setDialog('delete')} onOpenPos={onOpenPos} />} />
            : <Detail key={c.id} c={c} d={d} focus={focus} lists={lists} onDial={onDial} onCall={onCall} onText={onText} onDelete={() => setDialog('delete')} onOpenPos={onOpenPos} />}
        </aside>}
      </main>

      {dialog === 'add' && <AddDialog d={d} onClose={() => setDialog(null)} onAdded={id => { setSel(id); setDialog(null); }} />}
      {dialog === 'hcphotos' && <HardcardPhotoUpload agent={d.agent} contacts={d.contacts} onClose={() => setDialog(null)} say={d.say} />}
      {guide && <ContactGuide close={() => setGuide(false)} />}
      {display.dialog}
      {dialog === 'dial' && <DialListBuilder d={d} lost={lostIds} goodNow={isGood} onClose={() => setDialog(null)} onStarted={onDial} />}
      {dialog === 'import' && <ImportDialog d={d} onClose={() => setDialog(null)} allAgents={allAgents} />}
      {libIds && <RemoveDialog d={d} ids={libIds} agentName={agentName} onMoved={() => { setPicked(new Set()); if (c && libIds.includes(c.id)) setSel(null); }} onClose={() => setLibIds(null)} />}
      {dialog === 'delete' && c && <RemoveDialog d={d} ids={[c.id]} agentName={agentName} onClose={() => { if (!d.byId.has(c.id)) setSel(null); setDialog(null); }} />}
      {menu && d.byId.get(menu.id) && <CtxMenu at={menu} onClose={() => setMenu(null)}
        entries={[['Open in dialer', () => onDial(menu.id)] as [string, () => void], ...contactEntries(d, d.byId.get(menu.id)!, { onToday: d.today.some(r => r.contact.id === menu.id && !r.done), askRemove: () => setDialog('delete'), mail: onMail })]} />}
    </>
  );
}

/** A contact opened in place on the Contacts list: the key facts, recent notes, a note box and every action,
 *  whatever the contact's status (George, 2026-12-20). */
function RowMore({ c, d, pill, next, onToday, onDial, onCall, onText, onMail, onFull, onMove, onLibrary }: { c: Contact; d: D; pill: [string, string]; next: string; onToday: boolean;
  onDial: (id: string) => void; onCall?: (id: string) => void; onText?: (id: string) => void; onFull: () => void; onMove?: () => void; onLibrary: () => void;
  onMail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void }) {
  const [note, setNote] = useState('');
  const lines = notesNewestFirst(c.notes).slice(0, 6);
  const phone = c.phone || c.backup, held = isHeld(c, d.now);
  const add = () => { if (note.trim()) { d.note(c.id, note); setNote(''); } };
  const facts: [string, string][] = ([['Phone', c.phone], ['Backup', c.backup], ['Job', [c.job, c.company].filter(Boolean).join(' at ')],
    ['Where', [[c.city, c.state].filter(Boolean).join(', '), c.zone ? ZONE_NAME[c.zone] ?? c.zone : ''].filter(Boolean).join(' · ')], ['List', c.list],
    ['Dials', `${c.dials}${c.lastDialed ? ` · last ${mdTime(c.lastDialed, TZ)}` : ''}`], ['Next', c.callAt ? mdTime(c.callAt, TZ) : next],
    ['Email', c.email ?? ''], ['Assigned', c.addedAt ? md(c.addedAt, TZ) : '']] as [string, string][]).filter(([, v]) => v);
  return <div className="rowmore" onClick={e => e.stopPropagation()}>
    <div className="rmfacts">
      <div className="rmpill"><span className={`pill ${pill[1]}`}>{pill[0]}</span>{held && <span className="muted"> {holdLabel(c, d.now, TZ)}</span>}</div>
      <dl>{facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
    </div>
    <div className="rmnotes">
      <div className="eyebrow">Recent notes</div>
      {lines.length ? <ul>{lines.map((l, i) => <li key={i}><NoteText text={l} /></li>)}</ul> : <p className="hint">No notes yet.</p>}
      <div className="row2 noteadd"><input value={note} placeholder="Add a note, press Enter" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button className="btn" disabled={!note.trim()} onClick={add}>Add</button></div>
    </div>
    <div className="rmacts">
      {phone ? <button className="btn primary" onClick={() => (onCall ? onCall(c.id) : onDial(c.id))}>Call {phone}</button> : <button className="btn" onClick={onFull}>Add a number</button>}
      <button className="btn" onClick={() => onDial(c.id)} title="Open in the dialer to set a result: callback, appointment, sold, not interested…">Set a result</button>
      {onText && phone && <button className="btn" onClick={() => onText(c.id)}>Text</button>}
      <button className="btn" disabled={onToday} onClick={() => d.pin(c.id)}>{onToday ? 'On Today' : 'Add to Today'}</button>
      <button className="btn" onClick={() => d.pin(c.id, true)}>Call next</button>
      {held ? <button className="btn" onClick={() => d.resume(c.id)}>Resume</button>
        : <><button className="btn" onClick={() => d.hold(c.id, 'pause')}>Pause</button><button className="btn" onClick={() => d.hold(c.id, 'rest')}>Rest</button></>}
      {onMail && <select className="btn" aria-label="Email or forms" value="" onChange={e => { const k = e.target.value as 'sale'; if (k) onMail(c, k); }}>
        <option value="">Email & forms…</option><option value="intro">Meeting introduction</option><option value="meeting">Meeting overview</option>
        <option value="sale">Policy summary</option><option value="nosale">No-cost benefits</option><option value="forms">Questionnaires</option>
        <option value="health">Health questions</option><option value="cv">Cash value</option><option value="arc">Ask Spotter</option></select>}
      <button className="btn" onClick={onFull}>Full record & edit</button>
      {onMove && <button className="btn" onClick={onMove}>Move to another agent</button>}
      <button className="btn" onClick={onLibrary}>Back to library</button>
    </div>
  </div>;
}

function Detail({ c, d, onDial, onCall, onDelete, onText, focus, lists, formOnly, onOpenPos }: { formOnly?: boolean; onOpenPos?: (id: string) => void; c: Contact; d: D; focus?: { field: keyof EditFields; n: number } | null; lists: string[]; onDial: (id: string) => void; onCall?: (id: string) => void; onDelete: () => void; onText?: (id: string) => void }) {
  const start = useMemo(() => fieldsOf(c), [c]);
  const [f, setF] = useState(start);
  const [note, setNote] = useState('');
  const [spOpen, setSpOpen] = useState(false);
  useEffect(() => setSpOpen(false), [c.id]);
  const plan = useMemo(() => planEdit(c, f, d.contacts, TZ, d.now), [c, f, d.contacts, d.now]);
  const dirty = (Object.keys(f) as (keyof EditFields)[]).some(k => f[k] !== start[k]);
  const formRef = useRef<HTMLDivElement>(null);
  // double-clicking a column in the table jumps to its field here
  useEffect(() => { if (!focus) return; const el = formRef.current?.querySelector<HTMLElement>(`[data-f="${focus.field}"]`);
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); } }, [focus?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = notesNewestFirst(c.notes);
  const events = d.log.filter(e => e.contactId === c.id).slice(-8).reverse();
  const input = (k: keyof EditFields, half = false) => (
    <label className={half ? 'half' : ''}><span>{EDIT_LABELS[k]}</span>
      <input data-f={k} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  );
  const save = () => { if (!plan.error && plan.changes.length) { d.batch('edit', { changed: [plan.contact] }, `${c.first} ${c.last}: ${plan.changes.length} change${plan.changes.length === 1 ? '' : 's'} saved.`); setF(fieldsOf(plan.contact)); } };
  return (
    <section className="panel line">
      {!formOnly && <>
      <div className="lhead"><div className="eyebrow">Contact · {c.list}</div>
        <span className={`pill ${pillFor(c)[1]}`}>{pillFor(c)[0]}</span></div>
      <h2 className="serif name">{c.first} {c.last}</h2>
      <div className="sub">{c.company}{c.job ? ` — ${c.job}` : ''}</div>
      <div className="sub muted">{c.city}{c.city ? ', ' : ''}{c.state} · {ZONE_NAME[c.zone] ?? c.zone} · {c.dials} dials · last {c.lastDialed ? md(c.lastDialed, TZ) : 'never'}</div>
      <HoldNote d={d} c={c} />
      {!!c.quals?.length && <div className="quals static">{c.quals.map(q => <span key={q} className="on">{q}</span>)}</div>}
      <SpouseLine c={c} />
      {c.list === 'POS' && <div className="posincontact">
        <div className="lhead"><b>Household</b>{onOpenPos && <button className="btn sm" onClick={() => onOpenPos(c.id)}>Open household page</button>}</div>
        <PeoplePanel c={c} d={d} />
      </div>}
      <div className="dact">
        <button className="callbtn sm" disabled={!c.phone} onClick={() => onDial(c.id)}>Open in dialer</button>
        <button className="btn" onClick={() => d.pin(c.id, true)} title="Put them at the top of Today">Call next</button>
        {!isHeld(c, Date.now()) && <><button className="btn" onClick={() => d.hold(c.id, 'pause')} title="Off Today until you resume">Pause</button>
          <button className="btn" onClick={() => d.hold(c.id, 'rest')} title="Off your list: goes back to the contact library to rest for 75 days">Rest 75 days</button></>}
        {(c.phone || c.backup) && <Reach id={c.id} phone={c.phone || c.backup} first={c.first} onText={onText} onCall={onCall} />}
        {c.linkedin && /^https:\/\//.test(c.linkedin) && <a className="btn" href={c.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
      </div>
      <HardcardPhotos agent={d.agent} c={c} onText={onText && (c.phone || c.backup) ? () => onText(c.id) : undefined} say={d.say} />
      </>}

      <div className="form" ref={formRef}>
        {input('first', true)}{input('last', true)}{input('phone', true)}{input('backup', true)}
        {f.backup.trim() && <button className="linkish" style={{ gridColumn: '1 / -1', justifySelf: 'start' }} onClick={() => setF({ ...f, phone: f.backup, backup: f.phone })}
          title="Swaps the two numbers; review below, then Save">Make the backup the main number</button>}
        {c.spouse?.first || spOpen
          ? <><div className="eyebrow spouse-h">Spouse · same household</div>{input('spFirst', true)}{input('spLast', true)}{input('spPhone', true)}{input('spEmail', true)}</>
          : <button className="linkish" style={{ gridColumn: '1 / -1', justifySelf: 'start' }} title="Keep their spouse on this contact, with their own number"
              onClick={() => { setSpOpen(true); setF({ ...f, spLast: f.spLast || c.last }); setTimeout(() => formRef.current?.querySelector<HTMLElement>('[data-f="spFirst"]')?.focus(), 0); }}>+ Add spouse</button>}
        {input('job', true)}{input('company', true)}{input('city', true)}{input('state', true)}
        <label className="half"><span>{EDIT_LABELS.list}</span><input data-f="list" list="ct-lists" value={f.list} onChange={e => setF({ ...f, list: e.target.value })} />
          <datalist id="ct-lists">{lists.map(l => <option key={l} value={l} />)}</datalist></label>
        {input('email', true)}
        <label className="half"><span>{EDIT_LABELS.status}</span><select data-f="status" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>
          {f.status === 'other' && <option value="other">{c.tag}</option>}
          {STATUS_PICK.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="half"><span>{EDIT_LABELS.dials}</span><input data-f="dials" type="number" min={0} max={999} value={f.dials} onChange={e => setF({ ...f, dials: e.target.value })} /></label>
        <label className="half"><span>{EDIT_LABELS.next}</span><input data-f="next" type="datetime-local" value={f.next} onChange={e => setF({ ...f, next: e.target.value })} /></label>
        <label className="half"><span>{EDIT_LABELS.added}</span><input data-f="added" type="date" value={f.added} onChange={e => setF({ ...f, added: e.target.value })} /></label>
        {input('linkedin')}
        <label><span>{EDIT_LABELS.notes} <small className="muted">one per line, oldest first</small></span>
          <textarea data-f="notes" rows={Math.min(8, Math.max(3, f.notes.split('\n').length + 1))} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
      </div>
      {dirty && (
        <div className={`preview ${plan.error ? 'err' : ''}`}>
          {plan.error ? plan.error : <>
            <b>Will save:</b>
            <ul>{plan.changes.map(x => <li key={x.field}>{EDIT_LABELS[x.field]}: <s>{x.from || 'blank'}</s> → {x.to || 'blank'}</li>)}</ul>
          </>}
          <div className="bar">
            <button className="btn" onClick={() => setF(start)}>Cancel</button>
            <button className="btn primary" disabled={!!plan.error || !plan.changes.length} onClick={save}>Save {plan.changes.length || ''} change{plan.changes.length === 1 ? '' : 's'}</button>
          </div>
        </div>
      )}

      {formOnly ? <button className="linkish danger del" onClick={onDelete}>Move back to the contact library</button> : <>
      <div className="fieldset">
        <label>Add a note</label>
        <div className="row2">
          <input value={note} placeholder="e.g. Muse: picked the Dallas number" onChange={e => setNote(e.target.value)}
                 onKeyDown={e => { if (e.key === 'Enter' && note.trim()) { d.note(c.id, note); setNote(''); } }} />
          <button className="btn" disabled={!note.trim()} onClick={() => { d.note(c.id, note); setNote(''); }}>Add</button>
        </div>
      </div>

      <div className="hist">
        <div className="eyebrow">Notes</div>
        {lines.length ? lines.slice(0, 10).map((l, i) => {
          const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/);
          return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>;
        }) : <p className="hint">No notes yet.</p>}
        {events.length > 0 && <>
          <div className="eyebrow" style={{ marginTop: 16 }}>Activity</div>
          {events.map((e, i) => <div className="hl" key={i}><span>{md(e.at, TZ)}</span><p>{e.kind === 'Tag' ? tagShort(e.tag) : e.kind === 'Dial' ? `Dial (${e.dials} total)` : e.kind}</p></div>)}
        </>}
        <button className="linkish danger del" onClick={onDelete}>Move back to the contact library</button>
      </div>
      </>}
    </section>
  );
}

function AddDialog({ d, onClose, onAdded }: { d: D; onClose: () => void; onAdded: (id: string) => void }) {
  const [v, setV] = useState<string[]>(IMPORT_COLUMNS.map(() => ''));
  const plan: ImportLine | undefined = v.some(x => x.trim())
    ? planImport([v], d.contacts, { now: d.now, nextId: newId })[0] : undefined;
  const add = () => {
    if (!plan?.contact) return;
    const ev = { at: Date.now(), contactId: plan.contact.id, list: plan.contact.list, first: plan.contact.first, last: plan.contact.last,
      phone: plan.contact.phone, kind: 'Import' as const, count: 1, tag: '', dials: 0 };
    d.batch('add contact', { added: [plan.contact], events: [ev] }, `${plan.name} added to ${plan.contact.list}.`);
    onAdded(plan.contact.id);
  };
  return (
    <Dialog title="Add a contact" onClose={onClose}>
      <div className="form">
        {IMPORT_COLUMNS.map((col, i) => (
          <label key={col} className={col === 'Notes' || col === 'LinkedIn' ? '' : 'half'}><span>{col}{i < 2 || col === 'State' ? ' *' : ''}</span>
            <input value={v[i]} autoFocus={i === 0} onChange={e => setV(v.map((x, j) => (j === i ? e.target.value : x)))} /></label>
        ))}
      </div>
      {plan && <p className={plan.ok ? 'okline' : 'errline'}>{plan.ok ? plan.result.replace('Will import', 'Will be added') : plan.result}</p>}
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!plan?.ok} onClick={add}>Add contact</button></div>
    </Dialog>
  );
}

function ImportDialog({ d, onClose, allAgents }: { d: D; onClose: () => void; allAgents?: { id: string; name: string }[] }) {
  const [text, setText] = useState('');
  const [hc, setHc] = useState(false);
  const [plan, setPlan] = useState<ImportLine[] | null>(null);
  const [checking, setChecking] = useState(false);
  // admin: also skip anyone already on another agent's Dispatch (George, 2026-11-27)
  const check = async () => {
    let others: OtherHolder[] = [];
    if (allAgents) {
      setChecking(true);
      const name = new Map(allAgents.map(a => [a.id, a.name]));
      const rows = await loadAllContacts(allAgents.map(a => a.id), true).catch(() => []);
      others = rows.filter(r => r.a !== d.agent).map(r => { const [first, ...rest] = r.n.split(' ');
        return { first, last: rest.join(' '), company: r.co, phone: r.p, backup: r.b, tag: r.t, where: `${r.n}, on ${name.get(r.a) ?? r.a}'s ${r.l}` }; });
      setChecking(false);
    }
    setPlan(planImport(parseTable(text), d.contacts, { now: d.now, nextId: newId, hardcards: hc, others }));
  };
  /** Several files or a whole folder at once (George, 2026-12-20): each file's header row is dropped, the rows go in one after another. */
  const pickFiles = async (picked: File[]) => {
    const files = picked.filter(f => /\.(csv|tsv|txt|xlsx|xlsm|xls)$/i.test(f.name));
    if (!files.length) { d.say('No CSV or Excel files in what you picked.', 'warn'); return; }
    if (files.length === 1) { try { setText(await readTableFile(files[0])); } catch (err) { d.say((err as Error).message, 'warn'); } return; }
    const rows: string[][] = [], bad: string[] = [];
    for (const f of files) { try { rows.push(...dropHeader(parseTable(await readTableFile(f)))); } catch (err) { bad.push(f.name); } }
    if (bad.length) d.say(`Couldn't read ${bad.join(', ')}.`, 'warn');
    setText(rows.map(r => r.map(x => String(x ?? '').replace(/[\t\n\r]+/g, ' ')).join('\t')).join('\n'));
    d.say(`Read ${files.length - bad.length} files: ${rows.length.toLocaleString('en-US')} rows.`);
  };
  const good = plan?.filter(x => x.ok) ?? [];
  const run = () => {
    const added = good.filter(x => !x.update).map(x => x.contact!);
    const changed = good.filter(x => x.update).map(x => x.contact!);
    const byList = new Map<string, number>();
    for (const c of added) byList.set(c.list, (byList.get(c.list) ?? 0) + 1);
    const events = [...byList].map(([list, n]) => ({ at: Date.now(), contactId: '', list, first: '', last: '', phone: '', kind: 'Import' as const, count: n, tag: '', dials: 0 }));
    d.batch('import', { added, changed, events }, `Imported ${added.length}${changed.length ? `, filled in results on ${changed.length}` : ''}, skipped ${(plan?.length ?? 0) - good.length}.`);
    onClose();
  };
  return (
    <Dialog title="Import contacts" onClose={onClose} wide>
      {!plan ? <>
        <p className="hint">Paste rows from a spreadsheet, or pick CSV or Excel files (as many as you like, or a whole folder). Columns in this order (a header row is fine):</p>
        <p className="cols">{IMPORT_COLUMNS.join(' · ')}</p>
        <p className="hint">Already worked somewhere else? Add {WORKED_COLUMNS.join(' · ')} after Notes, and each contact keeps its result and dials.</p>
        <textarea rows={9} value={text} onChange={e => setText(e.target.value)} placeholder={'Avery\tCalloway\t214-555-0101\tDriver\tLonestar Freight\tDallas\tTX'} />
        <div className="bar left">
          <label className="filepick btn">Choose files<input type="file" accept={TABLE_FILES} multiple onChange={e => { void pickFiles([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>
          <label className="filepick btn">Choose a folder<input type="file" multiple {...{ webkitdirectory: '' }} onChange={e => { void pickFiles([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>
          <label className="check"><input type="checkbox" checked={hc} onChange={e => setHc(e.target.checked)} /> These are Hardcards (union) contacts</label>
        </div>
        <p className="hint">Nothing is saved yet. The next step shows what will be imported and what will be skipped.</p>
        <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!text.trim() || checking} onClick={() => void check()}>{checking ? 'Checking every agent\u2026' : 'Check the list'}</button></div>
      </> : <>
        <p><b>{good.length}</b> will be imported, <b>{plan.length - good.length}</b> skipped.</p>
        <div className="plan">
          {plan.map(x => <div key={x.line} className={x.ok ? 'ok' : 'no'}><span>{x.line}</span><b>{x.name || '—'}</b><em>{x.result}</em></div>)}
        </div>
        <div className="bar"><button className="btn" onClick={() => setPlan(null)}>Back</button>
          <button className="btn primary" disabled={!good.length} onClick={run}>Import {good.length}</button></div>
      </>}
    </Dialog>
  );
}

