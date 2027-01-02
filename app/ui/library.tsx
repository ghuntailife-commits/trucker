'use client';
// Contact library (admin, George 2026-11-26): the connected spreadsheet, living in the app. Pick contacts, pick the agent,
// see what will happen, send. Only agents licensed in a contact's state can get it.
import { readTableFile, TABLE_FILES } from '../../src/contacts/fileText';
import { useSort } from './sort';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { searchContacts } from '../../src/search/conditions';
import type { AgentId } from '../../src/team/agents';
import type { Team } from '../../src/app-store/useTeam';
import type { Library } from '../../src/app-store/useLibrary';
import { alreadyWorked, givenCounts, licensed, licensedSet, planHandout, stateCounts, statesFor, fromSheet, libraryFromTable, planLibraryAdd, checkOtherAgents, uploadedAt, type HandoutLine, type LibraryAddPlan, type StateCount } from '../../src/library/library';
import type { Contact } from '../../src/rules/types';
import { parseTable } from '../../src/contacts/csv';
import { LIVE, db, signInGoogle } from '../../src/live/supabase';
import { readLeadLibrary } from '../../src/live/sheets';
import { parseState, STATES } from '../../src/contacts/states';
import styles from './inventory.module.css';
import { addDays, mdTime, zoned } from '../../src/rules/time';
import { toDateInput } from '../../src/contacts/edit';
import { Dialog, TZ, ShowCount } from './shared';
import { DncReview } from './dncReview';
import { optedOut } from '../../src/optout/optOut';
import { MoveContacts } from './transfer';
import { useRangePick } from './rangePick';
import type { LibraryContact } from '../../src/library/library';
import { isAged, isResting, needsDncCheck } from '../../src/library/resting';
import { LeadOverview } from './leadOverview';
import { HardcardPhotos, HardcardPhotoUpload } from './hcPhotos';
import { LIB_PHOTOS, hcPhotoIds, moveHcPhotos } from '../../src/live/hcPhotos';
import { orphanPhotoHomes } from '../../src/library/hcCarry';
import { loadAgentData } from '../../src/app-store/useTeam';

type Show = 'numbers' | 'open' | 'given' | 'all';
type Inventory = 'all' | 'review' | 'soon' | 'shared';
const numberKeys = (c:LibraryContact) => [...new Set([c.phone,c.backup].map(value=>
  (value || '').replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'')).filter(n=>n.length===10))];

type Kind = 'all' | 'fresh' | 'aged';
let seq = 0;
const newId = () => `c-${Date.now().toString(36)}-l${(seq++).toString(36)}`;
/** Has a number to dial (George, 2026-12-21: contacts with numbers get their own home in the library). */
const hasNumber = (c: { phone?: string; backup?: string }) => !!(c.phone?.trim() || c.backup?.trim());
const md = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric' }).format(ms);

const stateOptions = (list: StateCount[], theirs = false, off = false) => [...list].sort((a, b) => a.state.localeCompare(b.state)).map(s =>
  <option key={s.state} value={s.state} disabled={off} className={theirs ? 'licd' : undefined}>{theirs ? '✓ ' : ''}{s.state} ({s.open.toLocaleString('en-US')} not given out)</option>);

export function LibraryPage({ t, lib, now, say, onLicenses, mine = [], onCleared, here = '', onHereCleared }: { here?: string; onHereCleared?: (id: string, o: { byName: string; reason: string }) => void; t: Team; lib: Library; now: number; say: (s: string, k?: 'ok' | 'warn') => void; onLicenses: () => void; mine?: Contact[]; onCleared?: (nums: string[]) => void }) {
  const agents = t.team.agents.filter(a => a.active);
  const [dncOpen, setDncOpen] = useState(false);
  const [stateAsked, setState] = useState<string>('all');
  // contacts agents sent back from their lists show up as soon as the library opens
  useEffect(() => { void lib.pullReturns().then(n => { if (n) say(`${n} contact${n === 1 ? '' : 's'} came back from agents with their notes.`); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // contacts an agent already works (brought over from a sheet or imported by the agent) leave Not given out by
  // themselves each time the library opens (George, 2026-12-19)
  const swept = useRef(false);
  useEffect(() => {
    if (!lib.ready || swept.current) return; swept.current = true;
    void (async () => {
      const lists = await Promise.all(t.team.agents.map(async a => ({ name: a.name, contacts: await lib.contactsOf(a.id, now).catch(() => [] as Contact[]) })));
      // only agents whose list loaded: a list that failed to load would make every photo look left behind
      void carryLeftPhotos(lists.map((l, i) => ({ id: t.team.agents[i].id, ids: new Set(l.contacts.map(c => c.id)) })).filter(a => a.ids.size > 0));
      const who = alreadyWorked(lib.lib, lists, now);
      if (!who.size) return;
      lib.markGiven(who, now);
      say(`${who.size.toLocaleString('en-US')} contact${who.size === 1 ? ' was' : 's were'} already on an agent’s list, so ${who.size === 1 ? 'it moved' : 'they moved'} to Given out.`);
    })();
  }, [lib.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Hardcard photos in the library (George, 2026-12-20): which library contacts have photos, and bringing back photos
  // that hardcards left on an agent's account before photos travelled with them
  const [photoIds, setPhotoIds] = useState<Set<string>>(new Set());
  const loadPhotoIds = () => { if (LIVE) hcPhotoIds(LIB_PHOTOS).then(setPhotoIds).catch(() => {}); };
  useEffect(loadPhotoIds, []); // eslint-disable-line react-hooks/exhaustive-deps
  const markHardcard = (ids: Iterable<string>) => lib.markHardcard([...ids]);
  const carryLeftPhotos = async (onLists: { id: string; ids: Set<string> }[]) => {
    if (!LIVE) return;
    let n = 0; const toLib: string[] = [];
    for (const a of onLists) {
      const have = await hcPhotoIds(a.id).catch(() => new Set<string>());
      const orphans = [...have].filter(id => !a.ids.has(id));
      if (!orphans.length) continue;
      const log = (await loadAgentData(a.id, now, TZ).catch(() => null))?.log ?? [];
      for (const [id, home] of orphanPhotoHomes(orphans, a.id, lib.lib, lib.handouts, log)) {
        const moved = await moveHcPhotos({ agent: a.id, id }, home.agent ? { agent: home.agent, id: home.contactId! } : { agent: LIB_PHOTOS, id: home.libId }).catch(() => 0);
        if (moved) { n++; toLib.push(home.libId); }
      }
    }
    if (!n) return;
    markHardcard(toLib); loadPhotoIds();
    say(`${n} hardcard${n === 1 ? '' : 's'} got ${n === 1 ? 'its photos' : 'their photos'} back: they had stayed on the agent who sent ${n === 1 ? 'it' : 'them'} back.`);
  };
  /** Photos uploaded for contacts already given out go on to the agent who has them. */
  const sendOnPhotos = async (ids: string[]) => {
    const given = new Set(lib.lib.filter(c => c.givenTo && ids.includes(c.id)).map(c => c.id));
    let n = 0;
    for (const libId of given) {
      const h = [...lib.handouts].reverse().find(x => !x.undoneAt && x.items.some(it => it.libId === libId));
      const it = h?.items.find(x => x.libId === libId);
      if (h && it && await moveHcPhotos({ agent: LIB_PHOTOS, id: libId }, { agent: h.agent, id: it.contactId }).catch(() => 0)) n++;
    }
    if (n) say(`${n} of those ${n === 1 ? 'was' : 'were'} already given out, so the photo${n === 1 ? ' went' : 's went'} to the agent who has ${n === 1 ? 'it' : 'them'}.`);
  };
  const [photoFor, setPhotoFor] = useState<LibraryContact | null>(null);
  const [photoUpload, setPhotoUpload] = useState(false);
  const [hcOnly, setHcOnly] = useState(false);
  const [show, setShow] = useState<Show>('numbers');
  const [inventory,setInventory] = useState<Inventory>('all');
  const [kind, setKind] = useState<Kind>('all');
  const [view, setView] = useState<'library' | 'agents'>('library');   // Agents' lists (George, 2026-12-03)
  const [q, setQ] = useState('');
  const [to, setTo] = useState<AgentId | ''>('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [firstN, setFirstN] = useState(10);
  const [plan, setPlan] = useState<HandoutLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const agent = agents.find(a => a.id === to);
  const [adding, setAdding] = useState<null | (LibraryAddPlan & { from: string })>(null);
  const [reading, setReading] = useState('');
  const [over, setOver] = useState<string | null>(null);
  const [limit, setLimit] = useState(Number.MAX_SAFE_INTEGER);   // every row: only the ones on screen are drawn (George, 2026-12-15)
  const [importing, setImporting] = useState(false);
  const [moving, setMoving] = useState(false);
  const [editing, setEditing] = useState<LibraryContact | null>(null);
  const [editFocus, setEditFocus] = useState<string | undefined>();
  const edit = (c: LibraryContact, field?: string) => { setEditFocus(field); setEditing(c); };
  const [deleting, setDeleting] = useState<LibraryContact[] | null>(null);

  // While an agent is picked, only contacts in their licensed states show, on every tab (George, 2026-12-30). The checks
  // across the library (DNC, rest ending, shared numbers) keep covering everyone.
  const lic = useMemo(() => (agent && inventory === 'all' ? licensedSet(agent.states) : null), [agent, inventory]);
  const state = lic && stateAsked !== 'all' && !lic.has(stateAsked) ? 'all' : stateAsked;
  const mineToo = useMemo(() => (lic ? lib.lib.filter(c => lic.has(c.state)) : lib.lib), [lib.lib, lic]);
  const counts = useMemo(() => stateCounts(lib.lib, now), [lib.lib, now]);
  const groups = useMemo(() => (agent ? statesFor(counts, agent.states) : null), [counts, agent]);
  const theirOpen = groups?.theirs.reduce((n, s) => n + s.open, 0) ?? 0;
  const given = useMemo(() => givenCounts(lib.lib), [lib.lib]);
  const assignedCount=given.reduce((n,x)=>n+x.n,0);
  const open = useMemo(() => lib.lib.filter(c => !c.givenTo && !isAged(c, now)).length, [lib.lib, now]);
  const noNumN = useMemo(() => mineToo.filter(c => !c.givenTo && !hasNumber(c)).length, [mineToo]);
  const agedNumN = useMemo(() => mineToo.filter(c => !c.givenTo && hasNumber(c) && isAged(c, now)).length, [mineToo, now]);
  const numbersN = useMemo(() => mineToo.filter(c => !c.givenTo && hasNumber(c)).length, [mineToo]);
  // Smart search (George, 2026-12-12: searching "local" in the library should find all the matches): any words in any
  // field incl. phone, job and notes, last 4 digits, best first; typing never waits on the list
  const qLate = useDeferredValue(q);
  const found = useMemo(() => (qLate.trim() ? searchContacts(lib.lib, qLate, Date.now()) : null), [lib.lib, qLate]);
  const shared = useMemo(()=>{
    const seen=new Map<string,string>();
    const ids=new Set<string>();
    for (const c of lib.lib) for (const key of numberKeys(c)) {
      const prior=seen.get(key);
      if (prior && prior!==c.id) { ids.add(prior);ids.add(c.id); }
      else seen.set(key,c.id);
    }
    return ids;
  },[lib.lib]);
  const inventorySets = useMemo(()=>{
    const review=new Set<string>(), soon=new Set<string>();
    const until=addDays(now,7,TZ);
    for(const c of lib.lib){
      if(needsDncCheck(c)) review.add(c.id);
      else if(isResting(c,now) && c.restUntil!=null && c.restUntil<=until) soon.add(c.id);
    }
    return {review,soon,shared};
  },[lib.lib,now,shared]);
  const rows = useMemo(() => {
    const out = (found ? found.hits : lib.lib).filter(c => (!lic || lic.has(c.state)) && (inventory==='all' || inventorySets[inventory].has(c.id)) && (!hcOnly || c.hardcard || photoIds.has(c.id)) && (state === 'all' || c.state === state) && (show === 'all' || (show === 'numbers' ? !c.givenTo && hasNumber(c) && (kind === 'all' || (kind === 'aged') === isAged(c, now)) : show === 'open' ? !c.givenTo && !hasNumber(c) : !!c.givenTo)));
    return out;
  }, [lib.lib, lic, state, show, kind, found, now, hcOnly, photoIds, inventory, inventorySets]);
  const { sorted: sorted0, sort, th } = useSort(rows, { name: c => `${c.last} ${c.first}`, company: c => c.company, st: c => c.state, loc: c => `${c.city} ${c.state}`,
    phone: c => c.phone, kind: c => (isAged(c, now) ? 1_000_000 + (c.history?.dials ?? 0) : 0), back: c => c.history?.returnedAt ?? uploadedAt(c) ?? null, rest: c => c.restUntil ?? null, last: c => c.history?.lastDialed ?? null, given: c => c.givenTo, at: c => c.givenAt, up: c => uploadedAt(c) });
  const [sortAtSearch, setSortAtSearch] = useState<typeof sort | undefined>(undefined);
  useEffect(() => setSortAtSearch(found ? sort : undefined), [!!found]); // eslint-disable-line react-hooks/exhaustive-deps
  const sortedRows = found && sort === sortAtSearch ? rows : sorted0;   // while searching: best matches first, until a header is clicked
  // on the Resting tab, resting contacts can be picked and sent to an agent straight from there, without making them
  // ready first (George, 2026-12-18: "keep them in the resting tab but allow them to be moved anyways")
  const canPick = (c: typeof rows[number]) => !c.givenTo && !needsDncCheck(c) && (show === 'numbers' || !isResting(c, now)) && (!agent || licensed(agent.states, c.state));
  const pickable = useMemo(() => sortedRows.filter(canPick), [sortedRows, agent, now, show]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownRows = useMemo(() => sortedRows.slice(0, limit), [sortedRows, limit]);
  const shownIds = useMemo(() => shownRows.map(c => c.id), [shownRows]);
  const byId = useMemo(() => new Map(shownRows.map(c => [c.id, c])), [shownRows]);
  const hiddenCount = useMemo(()=>{
    if(!picked.size) return 0;
    return picked.size-shownIds.reduce((n,id)=>n+Number(picked.has(id)),0);
  },[shownIds,picked]);
  const pick = useRangePick(setPicked, shownIds, id => { const c = byId.get(id); return !!c && canPick(c); });
  const allPicked = useMemo(() => !!pickable.length && pickable.every(c => picked.has(c.id)), [pickable, picked]);
  // only the rows in view are drawn, so All states with every contact scrolls smoothly (George, 2026-12-15: 37,859 rows)
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstRow = useRef<HTMLTableRowElement>(null);
  const [win, setWin] = useState({ top: 0, h: 900 });
  const [rowH, setRowH] = useState(39);
  useEffect(() => {
    const el = scrollRef.current; if (!el) return;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setWin({ top: el.scrollTop, h: el.clientHeight })); };
    on(); el.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { cancelAnimationFrame(raf); el.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  // row height for the spacer rows: the average of the rows drawn, and only a few re-measures per list. Measuring just
  // the first row looped forever when rows had different heights (George, 2026-12-19: picked Bradley, sorted by company,
  // "Dispatch hit a problem", React #185): a new height moved the window, a different first row gave another height.
  const measured = useRef({ key: null as unknown, n: 0 });
  useLayoutEffect(() => {
    const body = firstRow.current?.parentElement; if (!body) return;
    if (measured.current.key !== shownRows) measured.current = { key: shownRows, n: 0 };
    if (measured.current.n >= 3) return;
    const rs = [...body.children].filter(r => !r.getAttribute('aria-hidden')) as HTMLElement[];
    if (!rs.length) return;
    const h = rs.reduce((a, r) => a + r.offsetHeight, 0) / rs.length;
    if (Math.abs(h - rowH) > 1) { measured.current.n++; setRowH(h); }
  });
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [state, to, show, qLate, sort, inventory, kind, hcOnly]);
  const winFrom = Math.max(0, Math.floor(win.top / rowH) - 30);
  const winTo = Math.min(shownRows.length, Math.ceil((win.top + win.h) / rowH) + 30);
  const pickFirst = () => setPicked(new Set(pickable.slice(0, firstN).map(c => c.id)));
  const choose = (id: AgentId | '') => {
    setTo(id);
    const a = agents.find(x => x.id === id);
    if (a) setPicked(p => new Set([...p].filter(pid => { const c = lib.lib.find(x => x.id === pid); return c && licensed(a.states, c.state); })));
  };
  const asked = useRef(0);   // only the newest preview opens, and none after Send (George, 2026-12-29: one send went out twice)
  const review = async (who = agent, ids = [...picked]) => {
    if (!who || !ids.length || busy) return;
    const mine = ++asked.current;
    const theirs = await lib.contactsOf(who.id, now);
    const base = planHandout(ids, lib.lib, { id: who.id, name: who.name, states: who.states }, theirs, { now, nextId: newId, resting: show === 'numbers' });
    // nobody else may already have them (George, 2026-11-26)
    const others = await Promise.all(t.team.agents.filter(a => a.id !== who.id).map(async a => ({ id: a.id, name: a.name, contacts: await lib.contactsOf(a.id, now) })));
    if (mine === asked.current) setPlan(checkOtherAgents(base, others));
  };
  // drag a contact (or every picked contact, when the one you drag is picked) onto an agent's card
  const dragIds = (id: string) => (picked.has(id) ? [...picked] : [id]);
  const dropOn = (id: AgentId, e: React.DragEvent) => {
    e.preventDefault(); setOver(null);
    const ids = (e.dataTransfer.getData('text/plain') || '').split(',').filter(Boolean);
    const a = agents.find(x => x.id === id);
    if (!a || !ids.length) return;
    setTo(id); setPicked(new Set(ids)); review(a, ids);
  };
  // adding to the library: preview first, then add
  // every agent's contacts, so nothing already on someone's list comes into the library again
  const everyone = async () => (await Promise.all(t.team.agents.map(async a => (await lib.contactsOf(a.id, now)).map(c => ({ ...c, agent: a.name }))))).flat();
  /** One file, many files, or whole folders at once (George, 2026-12-20). Every file is read with its own header row;
   *  people in more than one file are added once. Files that aren't tables (pictures, PDFs…) are passed over. */
  const importCsv = async (picked: File[]) => {
    const files = picked.filter(f => /\.(csv|tsv|txt|xlsx|xlsm|xls)$/i.test(f.name));
    if (!files.length) { say('No CSV or Excel files in what you picked.', 'warn'); return; }
    const all: LibraryContact[] = [], bad: string[] = [];
    for (const [k, f] of files.entries()) {
      setReading(`Reading ${k + 1} of ${files.length}…`);
      try { all.push(...libraryFromTable(parseTable(await readTableFile(f)), i => `${newId()}-${k}-${i}`)); }
      catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    setReading('');
    if (bad.length) say(`Couldn't read ${bad.length} file${bad.length === 1 ? '' : 's'}: ${bad.slice(0, 2).join('; ')}${bad.length > 2 ? '…' : ''}`, 'warn');
    if (!all.length) return;
    setAdding({ ...planLibraryAdd(all, lib.lib, await everyone().catch(() => mine)), from: files.length === 1 ? files[0].name : `${files.length} files` });
  };
  const readSheet = async (resume = false) => {
    if (!resume) try { sessionStorage.removeItem('dispatch-read-library-tried'); } catch {}
    setReading('Reading your connected spreadsheet (read only)…');
    try {
      const { data } = await db().auth.getSession();
      const token = data.session?.provider_token;
      // No Google token, or one from the plain sign-in without spreadsheet access: ask Google once (read only),
      // then pick up the read automatically when Google sends George back here.
      const askGoogle = () => { try { sessionStorage.setItem('dispatch-read-library', '1'); } catch {} setReading(''); return signInGoogle(true); };
      if (!token) return askGoogle();
      let tabs;
      try { tabs = await readLeadLibrary(token); }
      catch (e) { if (/permission|sign-in expired/i.test((e as Error).message) && !sessionStorage.getItem('dispatch-read-library-tried')) { sessionStorage.setItem('dispatch-read-library-tried', '1'); return askGoogle(); } throw e; }
      try { sessionStorage.removeItem('dispatch-read-library-tried'); } catch {}
      const all = tabs.flatMap(x => fromSheet(x.tab, x.rows, i => `${newId()}-${i}`));
      setReading('');
      setAdding({ ...planLibraryAdd(all, lib.lib, await everyone().catch(() => mine)), from: `connected spreadsheet (${tabs.length} tabs)` });
    } catch (e) { setReading(''); say((e as Error).message, 'warn'); }
  };
  // back from Google's permission screen: carry on reading the sheet
  useEffect(() => {
    if (!LIVE) return;
    let go = false; try { go = sessionStorage.getItem('dispatch-read-library') === '1'; sessionStorage.removeItem('dispatch-read-library'); } catch {}
    if (go) void readSheet(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const addNow = () => {
    if (!adding) return;
    lib.addToLibrary(adding.add);
    say(`${adding.add.length.toLocaleString('en-US')} contacts added to the library.`);
    setAdding(null);
  };
  const send = async () => {
    if (!agent || !plan || busy) return;
    asked.current++; setBusy(true);
    const n = await lib.send(plan, { id: agent.id, name: agent.name, states: agent.states }, Date.now());
    setBusy(false); setPlan(null); setPicked(new Set());
    say(n ? `Sent ${n} contact${n === 1 ? '' : 's'} to ${agent.name}.${agent.id === t.viewer ? '' : ` They show up in ${agent.name}'s lists next time ${agent.name} opens Dispatch.`}` : 'Nothing was sent. These contacts may already be given out.', n ? 'ok' : 'warn');
  };
  const undo = async (id: string) => {
    const r = await lib.undo(id, Date.now());
    say(`${r.back} went back to the library.${r.kept.length ? ` ${r.kept.length} stayed with the agent because they were already called.` : ''}`, r.kept.length ? 'warn' : 'ok');
  };
  const [historyLimit, setHistoryLimit] = useState(5);
  const [historyAgent, setHistoryAgent] = useState('');
  const matchingHistory = useMemo(()=>lib.handouts.filter(h=>!historyAgent||h.agent===historyAgent).reverse(),[lib.handouts,historyAgent]);
  const recent = matchingHistory.slice(0,historyLimit);
  const known = new Set(agents.map(a => a.name.toLowerCase()));

  return (
    <>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">Admin · Inventory and assignment</div>
          <h1>Contact library</h1>
          <div className="passbar"><span>Pick contacts, pick the agent, review, send. Agents only get states they are licensed in.</span></div>
          <div className="seg coachtabs libview" role="tablist" aria-label="Library view">
            {([['library', 'Library'], ['agents', 'Agents’ lists']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
          </div>
        </div>
        <div className="strip s4">
          {([['In the library', lib.lib.length, ''], ['Not given out', lib.lib.length - assignedCount, 'green'], ['Given out', assignedCount, 'blue'], ['Picked', picked.size, picked.size ? 'amber' : '']] as [string, number, string][])
            .map(([l, v, tone]) => <div className="cell" key={l}><span>{l}</span><b className={tone}>{v.toLocaleString('en-US')}</b></div>)}
        </div>
      </section>

      {view === 'agents' && <main className="work single"><LeadOverview agents={agents} contactsOf={lib.contactsOf} now={now} onSend={id => { setView('library'); setInventory('all'); setShow('open'); setState('all'); choose(id); setFirstN(200); }} /></main>}
      {dncOpen && <DncReview agents={t.team.agents} here={here} onHere={(id, o) => onHereCleared?.(id, o)} byName={t.team.agents.find(a => a.id === (t.person?.agent_id ?? 'george'))?.name ?? 'George'}
        demo={mine.filter(optedOut).map(contact => ({ agent: here, contact }))} say={say} onClose={() => setDncOpen(false)} />}
      {view === 'library' && <main className="work single libwork">
        <section className="panel libside">
          <h3>Agents <button className="linkish" onClick={onLicenses}>My states</button></h3>
          <p className="hint dragtip">Drag contacts onto an agent to send them. Tick several first to drag them all.</p>
          <ul className="lic agentdrop">
            {agents.map(a => <li key={a.id} className={`${over === a.id ? 'over' : ''} ${to === a.id ? 'on' : ''}`}
              onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(a.id); }} onDragLeave={() => setOver(o => (o === a.id ? null : o))}
              onDrop={e => dropOn(a.id, e)} onClick={() => choose(to === a.id ? '' : a.id)} title={to === a.id ? 'Click again to show every state' : `Show only contacts in ${a.name}’s licensed states`}>
              <b>{a.name}</b><span>{a.states.length ? a.states.map(s => parseState(s)?.abbr ?? s).join(', ') : 'No licensed states yet'}</span></li>)}
          </ul>
          <h3>States</h3>
          <div className="stlist">
            <button className={state === 'all' ? 'on' : ''} onClick={() => setState('all')}><span>{agent ? `Fresh · ${agent.name}’s states` : 'Fresh · all states'}</span><em>{agent ? theirOpen : open}</em></button>
            {(groups?.theirs ?? counts).map(s => <button key={s.state} className={`${state === s.state ? 'on' : ''}${agent ? ' licd' : ''}`} onClick={() => setState(s.state)}>
              <span>{s.name}</span><em title={`${s.open} fresh and unassigned out of ${s.total}`}>{s.open}<small>/{s.total}</small></em></button>)}
            {!!groups?.others.length && <p className="hint">{groups.others.length} other state{groups.others.length === 1 ? '' : 's'} hidden: {agent!.name} isn’t licensed there.</p>}
          </div>
          <h3>Given out</h3>
          <ul className="lic">
            {given.map(g => <li key={g.name}><b>{g.name}</b><span>{g.n}{known.has(g.name.toLowerCase()) ? '' : ' · not on Dispatch yet'}</span></li>)}
          </ul>
        </section>

        <section className="panel queue">
          <div className={styles.wrap}>
            <div className="eyebrow">Across the library</div>
            <div className={styles.grid}>
              {([['review','DNC check'],['soon','Rest ends within 7 days'],['shared','Shared numbers']] as const).map(([key,label])=>
                <button key={key} aria-pressed={inventory===key} onClick={()=>{
                  if(inventory===key) {setInventory('all');return;}
                  setInventory(key);setShow('all');setKind('all');setState('all');setQ('');setHcOnly(false);
                  setLimit(Number.MAX_SAFE_INTEGER);
                }}><span>{label}</span><strong>{inventorySets[key].size.toLocaleString()}</strong></button>)}
              <button aria-haspopup="dialog" onClick={() => setDncOpen(true)}><span>Do Not Call on agents’ lists</span><strong aria-hidden>›</strong></button>
            </div>
            {inventory!=='all' && <div className={styles.scope}>
              <span>{rows.length.toLocaleString()} matching · {inventory==='shared' ? 'Same phone or backup on multiple records. Check households before editing.' : inventory==='soon' ? 'Rest dates exclude DNC review. Assignment checks still apply.' : 'Check each contact before clearing a restriction.'}</span>
              <button className="linkish" onClick={()=>setInventory('all')}>Clear inventory filter</button>
            </div>}
          </div>
          <div className="toolbar libbar">
            <div className="tabs" role="tablist">
              {([['numbers', `With numbers${numbersN ? ` ${numbersN.toLocaleString('en-US')}` : ''}`], ['open', `No number yet${noNumN ? ` ${noNumN.toLocaleString('en-US')}` : ''}`], ['given', 'Given out'], ['all', 'All']] as [Show, string][]).map(([k, l]) =>
                <button key={k} role="tab" aria-selected={show === k} className={show === k ? 'on' : ''} onClick={() => {setInventory('all'); setShow(k);}}
                  title={k === 'numbers' ? 'Every contact in the library with a number that isn’t out with an agent: fresh ones never given out, and aged ones that came back (handed back, worn out, untouched, or the agent left). Use the Fresh / Aged switch or sort any column.' : k === 'open' ? 'Contacts in the library that still need a number, fresh or aged.' : undefined}>{l}</button>)}
            </div>
            {show === 'numbers' && <div className="seg libkind" role="group" aria-label="Fresh or aged">
              {([['all', 'All'], ['fresh', 'Fresh'], ['aged', `Aged${agedNumN ? ` ${agedNumN.toLocaleString('en-US')}` : ''}`]] as [Kind, string][]).map(([k, l]) =>
                <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
            </div>}
            <select className="libstate" aria-label="Show one state" value={state} onChange={e => setState(e.target.value)}>
              <option value="all">{agent ? `Fresh · ${agent.name}’s states` : 'Fresh · all states'}</option>
              {groups ? <>
                <optgroup label={`${agent!.name} is licensed in`}>{stateOptions(groups.theirs, true)}</optgroup>
                {groups.others.length > 0 && <optgroup label="Not licensed">{stateOptions(groups.others, false, !!lic)}</optgroup>}
              </> : stateOptions(counts)}
            </select>
            <input className="libq" placeholder="Search name, phone, last 4, company, job, city, notes…" value={q} onChange={e => setQ(e.target.value)} />
            <label className="chk libhc" title="Only union hardcard contacts (marked hardcard, or with a photo)"><input type="checkbox" checked={hcOnly} onChange={e => setHcOnly(e.target.checked)} /> Hardcards</label>
            {found?.close && <span className="muted small" title="Nothing matched every word, so these are the closest">Close matches</span>}
            <div className="tbtns">
              <label className="sendto">Send to
                <select value={to} onChange={e => choose(e.target.value as AgentId | '')}>
                  <option value="">Pick an agent</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select></label>
              <span className="firstn">First <input type="number" min={1} max={500} value={firstN} onChange={e => setFirstN(Math.max(1, +e.target.value || 1))} />
                <button className="btn" disabled={!pickable.length} onClick={pickFirst}>Pick</button></span>
              <button className="btn" disabled={!!reading} onClick={() => setImporting(true)}>{reading ? 'Reading…' : 'Import contacts'}</button>
              <button className="btn" onClick={() => setMoving(true)} title="Open an agent's contacts and move some to another agent">Move between agents</button>
              {LIVE && <button className="btn" onClick={() => setPhotoUpload(true)} title="Upload hardcard photos, as many as you like (or a folder or .zip); matched to library contacts by file name">Hardcard photos</button>}
              {picked.size > 0 && <button className="btn danger" onClick={() => setDeleting(lib.lib.filter(c => picked.has(c.id)))}>Delete {picked.size}</button>}
              <button className="btn primary" disabled={!agent || !picked.size} onClick={() => review()}>Review {picked.size || ''}{agent ? ` for ${agent.name}` : ''}</button>
            </div>
          </div>
          {hiddenCount>0 && <div className={styles.scope} role="status">
            <strong>{hiddenCount} of {picked.size} selected outside this view</strong>
            <button className="btn sm" onClick={()=>setPicked(new Set(shownIds.filter(id=>picked.has(id))))}>Keep only shown</button>
            <button className="linkish" onClick={()=>setPicked(new Set())}>Clear selection</button>
          </div>}
          {agent && <div className="libnote">{!agent.states.length ? `${agent.name} has no licensed states yet. Add them in Admin > People to see contacts for them.`
            : lic ? `Showing only ${agent.name}’s licensed states: ${agent.states.join(', ')}.` : `${agent.name} is licensed in ${agent.states.join(', ')}. This check covers every state.`} {(lic || !agent.states.length) && <button className="linkish" onClick={() => choose('')}>Show every state</button>}</div>}
          <div className="tscroll tall" ref={scrollRef}>
            <table className="qt lib">
              <thead><tr>
                <th className="pickc"><input type="checkbox" aria-label="Pick every contact shown" checked={allPicked}
                  onChange={e => setPicked(x => { const s = new Set(x); for (const c of pickable) { if (e.target.checked) s.add(c.id); else s.delete(c.id); } return s; })} /></th>
                {th('name', 'Contact')}{show === 'numbers' ? th('kind', 'Fresh / Aged', '', -1) : th('up', 'Date uploaded', '', -1)}{th('company', 'Company — Role')}{th('st', 'State')}{th('loc', 'City')}{th('phone', 'Phone')}{show === 'numbers' ? <>{th('back', 'Came in', '', -1)}{th('last', 'Last dialed', '', -1)}{th('rest', 'Resting')}</> : <>{th('given', 'Given to')}{th('at', 'Date given', '', -1)}</>}
              </tr></thead>
              <tbody>
                {winFrom > 0 && <tr aria-hidden style={{ height: winFrom * rowH }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}
                {shownRows.slice(winFrom, winTo).map((c, i) => {
                  const ok = canPick(c), noLic = !c.givenTo && agent && !licensed(agent.states, c.state);
                  return <tr key={c.id} ref={i === 0 ? firstRow : undefined} className={`${picked.has(c.id) ? 'typed' : ''} ${noLic ? 'nolic' : ''} ${!c.givenTo ? 'draggable' : ''}`}
                    draggable={!c.givenTo} onDragStart={e => { e.dataTransfer.setData('text/plain', dragIds(c.id).join(',')); e.dataTransfer.effectAllowed = 'copy'; }}>
                    <td className="pickc"><input type="checkbox" disabled={!ok} aria-label={`Pick ${c.first} ${c.last}`} checked={picked.has(c.id)} onChange={e => pick(c.id, e.target.checked, e)} /></td>
                    <td className="strong" onDoubleClick={() => edit(c, 'first')}><button className="linkish libname" title="Edit or delete (or double-click any cell)" onClick={() => edit(c)}>{c.first} {c.last}</button>{(c.hardcard || photoIds.has(c.id)) && <button className={`libhcb${photoIds.has(c.id) ? ' has' : ''}`} onClick={() => setPhotoFor(c)} title={photoIds.has(c.id) ? 'Hardcard: see the photo' : 'Hardcard: no photo yet, click to add one'}>{photoIds.has(c.id) ? '📷' : 'HC'}</button>}{show !== 'numbers' && isAged(c, now) && <> <KindPill c={c} now={now} /></>}{needsDncCheck(c) && <> <span className="spill mini red" title={`Marked Do not call by ${c.history?.returnedBy ?? 'an agent'}. Nobody gets it until you clear it (wrong number or a mix-up). A real Do not call: delete it.`}>DNC check</span> <button className="linkish small" title="It was a wrong number or a mix-up: let it be handed out again" onClick={() => { lib.editContact(c.id, { dncCheck: false }); onCleared?.([c.phone, c.backup]); say(`${c.first} ${c.last} cleared: it can be handed out again.`); }}>Clear</button></>}{c.linkedin && /^https:\/\//.test(c.linkedin) && <> <a href={c.linkedin} target="_blank" rel="noopener noreferrer" className="li">in</a></>}</td>
                    {show === 'numbers' ? <td className="libkindc"><KindPill c={c} now={now} /></td> : <td onDoubleClick={() => edit(c, 'addedAt')} className="libup" title={uploadedAt(c) ? `Uploaded ${new Date(uploadedAt(c)!).toLocaleString('en-US', { timeZone: TZ })}` : 'No upload date on record'}>{uploadedAt(c) ? md(uploadedAt(c)!) : '—'}</td>}
                    <td onDoubleClick={() => edit(c, 'company')}>{c.company}{c.job ? ` — ${c.job}` : ''}</td>
                    <td onDoubleClick={() => edit(c, 'state')} className="strong">{c.state}{noLic && <span className="spill grey mini">Not licensed</span>}</td>
                    <td onDoubleClick={() => edit(c, 'city')}>{c.city}</td>
                    <td onDoubleClick={() => edit(c, 'phone')} className="mono">{c.phone || <span className="muted">Needs a number</span>}</td>
                    {show === 'numbers' ? <NumberCells c={c} now={now} /> : <>
                    <td onDoubleClick={() => edit(c, 'givenTo')}>{isResting(c, now) ? <span className="librest"><span className="spill mini amber" title={c.history ? `${c.history.reason || 'Rested'} · from ${c.history.returnedBy} · ${c.history.dials} dials` : 'Resting'}>Resting until {md(c.restUntil!)}</span></span> : c.givenTo ? <span className={`spill mini ${known.has(c.givenTo.toLowerCase()) ? 'teal' : 'grey'}`}>{c.givenTo}</span> : <span className="muted">—</span>}</td>
                    <td onDoubleClick={() => edit(c, 'givenAt')} className="muted">{c.givenAt ? md(c.givenAt) : ''}</td></>}
                  </tr>;
                })}
                {winTo < shownRows.length && <tr aria-hidden style={{ height: (shownRows.length - winTo) * rowH }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}
                {!rows.length && <tr><td colSpan={10} className="emptyrow">No contacts match.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="tfoot"><span>{rows.length > 100 && <ShowCount value={limit} total={rows.length} onChange={setLimit} />} {Math.min(limit, rows.length).toLocaleString('en-US')} of {rows.length.toLocaleString('en-US')}</span>
            <span>{LIVE ? 'Import a CSV any time. "Import from spreadsheet" reads the sheet once, read only, and leaves out anyone already given out.' : 'Demo: made-up library contacts.'}</span></div>
          {lib.handouts.length > 0 && <div className="handouts">
            <div className={styles.scope}><h3>Assignment history</h3>
              <select aria-label="Filter assignment history by agent" value={historyAgent} onChange={e=>{setHistoryAgent(e.target.value);setHistoryLimit(5);}}>
                <option value="">All agents</option>
                {[...new Map(lib.handouts.map(h=>[h.agent,h.agentName] as const))].map(([id,name])=><option key={id} value={id}>{name}</option>)}
              </select><span>{matchingHistory.length} batches</span></div>
            {recent.map(h => <div key={h.id} className="hrow"><span>{mdTime(h.at, TZ)}</span><b>{h.items.length} to {h.agentName}</b>
              {h.undoneAt ? <em>Undone {mdTime(h.undoneAt, TZ)}</em> : lib.handouts.slice(-5).some(batch=>batch.id===h.id) ? <button className="btn sm" onClick={() => undo(h.id)}>Undo</button> : <span>Sent</span>}</div>)}
            {matchingHistory.length>recent.length && <button className="linkish" onClick={()=>setHistoryLimit(n=>n+20)}>Show more assignments</button>}
          </div>}
        </section>
      </main>}

      {reading && <div className="toast ok">{reading}</div>}
      {adding && (
        <Dialog title="Add to the contact library?" onClose={() => setAdding(null)} wide>
          <p>From <b>{adding.from}</b>: <b>{adding.add.length.toLocaleString('en-US')}</b> will be added{adding.skipped.length ? <>, <b>{adding.skipped.length.toLocaleString('en-US')}</b> left out</> : ''}.</p>
          {(() => { const why = new Map<string, number>(); adding.skipped.forEach(s => { const w = s.why.replace(/^No state.*/, 'No state'); why.set(w, (why.get(w) ?? 0) + 1); });
            return why.size ? <ul className="skipwhy">{[...why].sort((a, b) => b[1] - a[1]).map(([w, n]) => <li key={w}>{w}: {n.toLocaleString('en-US')}</li>)}</ul> : null; })()}
          {adding.skipped.length > 0 && <details className="skiplist"><summary>See who was left out and where they are</summary>
            <div className="plan">{adding.skipped.slice(0, 500).map((s, i) => <div key={i}><span>–</span><b>{s.name || 'No name'}</b><em>{s.why}</em></div>)}
              {adding.skipped.length > 500 && <div><span /><b /><em>…and {(adding.skipped.length - 500).toLocaleString('en-US')} more</em></div>}</div>
          </details>}
          <div className="plan">
            {adding.add.slice(0, 200).map(c => <div key={c.id} className="ok"><span>✓</span><b>{c.first} {c.last}</b><em>{c.state} · {c.company || '—'}{c.phone ? '' : ' · needs a number'}</em></div>)}
            {adding.add.length > 200 && <div className="ok"><span /><b /><em>…and {(adding.add.length - 200).toLocaleString('en-US')} more</em></div>}
          </div>
          <div className="bar"><button className="btn" onClick={() => setAdding(null)}>Cancel</button>
            <button className="btn primary" disabled={!adding.add.length} onClick={addNow}>Add {adding.add.length.toLocaleString('en-US')} to library</button></div>
        </Dialog>
      )}
      {importing && <Dialog title="Import contacts" onClose={() => setImporting(false)}>
        <p>Add contacts to the library from a file, or from your connected spreadsheet. You&rsquo;ll see what gets added before anything is saved.</p>
        <div className="bar left">
          <label className="btn primary">Choose CSV or Excel files<input type="file" accept={TABLE_FILES} multiple hidden onChange={e => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) { setImporting(false); void importCsv(fs); } }} /></label>
          <label className="btn">Choose a folder<input type="file" multiple hidden {...{ webkitdirectory: '' }} onChange={e => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) { setImporting(false); void importCsv(fs); } }} /></label>
          {LIVE && <button className="btn" onClick={() => { setImporting(false); void readSheet(); }} title="Reads your connected spreadsheet once, read only. Contacts already given out are left out.">Import from spreadsheet</button>}
        </div>
        <p className="hint">Pick as many files as you like (Ctrl-click or Shift-click), or a whole folder; folders inside it are read too. People in more than one file are added once. Excel files: Dispatch reads the first sheet.</p>
      </Dialog>}
      {editing && <EditLibContact c={editing} focus={editFocus} onClose={() => setEditing(null)} onSave={p => { lib.editContact(editing.id, p); setEditing(null); say(`Saved ${p.first ?? editing.first} ${p.last ?? editing.last}.`); }}
        onDelete={() => { setDeleting([editing]); setEditing(null); }} />}
      {deleting && <Dialog title={deleting.length === 1 ? `Delete ${deleting[0].first} ${deleting[0].last}?` : `Delete ${deleting.length} contacts?`} onClose={() => setDeleting(null)}>
        <p>{deleting.length === 1 ? 'This contact comes' : `These ${deleting.length.toLocaleString('en-US')} contacts come`} out of the contact library for good. This can&rsquo;t be undone.</p>
        {deleting.some(c => c.givenTo) && <p className="hint">Anyone already given to an agent stays on that agent&rsquo;s list. Only the library copy is deleted.</p>}
        {deleting.length > 1 && <div className="plan">{deleting.slice(0, 100).map(c => <div key={c.id} className="no"><span>✕</span><b>{c.first} {c.last}</b><em>{c.state} · {c.company || '—'}</em></div>)}
          {deleting.length > 100 && <div className="no"><span /><b /><em>…and {(deleting.length - 100).toLocaleString('en-US')} more</em></div>}</div>}
        <div className="bar"><button className="btn" onClick={() => setDeleting(null)}>Cancel</button>
          <button className="btn danger" onClick={() => { const ids = deleting.map(c => c.id); lib.removeContacts(ids); setPicked(x => { const s = new Set(x); ids.forEach(i => s.delete(i)); return s; }); setDeleting(null); say(`Deleted ${ids.length} contact${ids.length === 1 ? '' : 's'} from the library.`); }}>Delete {deleting.length === 1 ? 'contact' : deleting.length.toLocaleString('en-US')}</button></div>
      </Dialog>}
      {photoFor && <Dialog title={`${photoFor.first} ${photoFor.last}: hardcard`} onClose={() => setPhotoFor(null)}>
        <HardcardPhotos agent={LIB_PHOTOS} say={say} c={{ id: photoFor.id, first: photoFor.first, last: photoFor.last, list: 'Hardcards' } as unknown as Contact}
          onChange={n => { if (n) markHardcard([photoFor.id]); loadPhotoIds(); }} />
        <p className="hint">The photo goes with {photoFor.first} when you send them to an agent, and comes back if they&rsquo;re sent back.</p>
        <div className="bar"><button className="btn primary" onClick={() => setPhotoFor(null)}>Done</button></div>
      </Dialog>}
      {photoUpload && <HardcardPhotoUpload agent={LIB_PHOTOS} everyone say={say} onClose={() => { setPhotoUpload(false); loadPhotoIds(); }}
        contacts={lib.lib.map(c => ({ ...c, list: 'Hardcards' }) as unknown as Contact)}
        onSaved={ids => { markHardcard(ids); void sendOnPhotos(ids).then(loadPhotoIds); }} />}
      {moving && <MoveContacts t={t} lib={lib} now={now} say={say} onClose={() => setMoving(false)} />}
      {plan && agent && (
        <Dialog title={`Send to ${agent.name}?`} onClose={() => setPlan(null)} wide>
          <p><b>{plan.filter(l => l.ok).length}</b> will go into {agent.name}&rsquo;s lists and be marked given to {agent.name} today{plan.some(l => !l.ok) ? <>, <b>{plan.filter(l => !l.ok).length}</b> won&rsquo;t</> : ''}. Same duplicate and Do Not Call check as Import.</p>
          <div className="plan">
            {plan.map(l => <div key={l.libId} className={l.ok ? 'ok' : 'no'}><span>{l.ok ? '✓' : '✕'}</span><b>{l.name}</b><em>{l.result}</em></div>)}
          </div>
          <div className="bar"><button className="btn" onClick={() => setPlan(null)}>Back</button>
            <button className="btn primary" disabled={busy || !plan.some(l => l.ok)} onClick={send}>Send {plan.filter(l => l.ok).length}</button></div>
        </Dialog>
      )}
    </>
  );
}

/** The licensed-states picker every agent opens from the profile menu. */
export function LicensesDialog({ states, onSave, onClose, who }: { states: string[]; onSave: (s: string[]) => void; onClose: () => void; who?: string }) {
  const ALL = useMemo(() => Object.keys(STATE_NAMES).sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b])), []);
  const [on, setOn] = useState(() => new Set(states.map(s => parseState(s)?.abbr).filter(Boolean) as string[]));
  return (
    <Dialog title={who ? `${who}'s licensed states` : 'My licensed states'} onClose={onClose} wide>
      <p>{who ? `Tick every state ${who} holds a license in. Library contacts can only go to ${who} in these states.` : 'Tick every state you hold a license in. The admin can only send you contacts in these states.'}</p>
      <div className="stgrid">
        {ALL.map(ab => <label key={ab} className={on.has(ab) ? 'on' : ''}><input type="checkbox" checked={on.has(ab)}
          onChange={e => setOn(x => { const s = new Set(x); if (e.target.checked) s.add(ab); else s.delete(ab); return s; })} />{STATE_NAMES[ab]}</label>)}
      </div>
      <div className="bar"><span className="muted">{on.size} picked</span>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => { onSave(ALL.filter(a => on.has(a)).map(a => STATE_NAMES[a])); onClose(); }}>Save</button></div>
    </Dialog>
  );
}
const STATE_NAMES: Record<string, string> = Object.fromEntries(Object.entries(STATES).filter(([k]) => k !== 'DC').map(([k, v]) => [k, v[0]]));

/** Edit one library contact (George, 2026-12-03). */
function EditLibContact({ c, onClose, onSave, onDelete, focus }: { c: LibraryContact; onClose: () => void; onSave: (p: Partial<LibraryContact>) => void; onDelete: () => void; focus?: string }) {
  // every column, George 2026-12-04 (dates are noon Eastern so they read the same everywhere)
  const day = (ms: number | null | undefined) => toDateInput(ms, TZ);
  const start = { first: c.first, last: c.last, company: c.company, job: c.job, state: c.state, city: c.city, phone: c.phone, backup: c.backup, linkedin: c.linkedin, notes: c.notes,
    givenTo: c.givenTo, givenAt: day(c.givenAt), addedAt: day(uploadedAt(c)) };
  const [f, setF] = useState(start);
  const st = parseState(f.state);
  const changed = (Object.keys(f) as (keyof typeof f)[]).filter(k => (f[k] ?? '') !== (start[k] ?? ''));
  const bad = !f.first.trim() && !f.last.trim() ? 'Give them a name.' : !st ? 'Pick a real state (like FL or Florida).' : f.givenAt && !f.givenTo.trim() ? 'Say who it was given to, or clear the date given.' : '';
  const fld = (k: keyof typeof f, label: string, wide = false, type = 'text') => <label className={`libfld${wide ? ' wide' : ''}`}><span>{label}</span>
    <input className="input" type={type} autoFocus={focus === k} value={f[k] ?? ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} /></label>;
  const noon = (s: string) => { const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? zoned(+m[1], +m[2], +m[3], 12, 0, TZ) : null; };
  const out = (): Partial<LibraryContact> => {
    const { givenAt, addedAt, ...rest } = f;
    const p: Partial<LibraryContact> = { ...rest, first: f.first.trim(), last: f.last.trim(), state: st!.abbr, givenTo: f.givenTo.trim() };
    if (givenAt !== start.givenAt || f.givenTo.trim() !== c.givenTo) p.givenAt = f.givenTo.trim() ? (noon(givenAt) ?? (c.givenAt ?? Date.now())) : null;
    if (addedAt !== start.addedAt) p.addedAt = noon(addedAt) ?? undefined;
    return p;
  };
  return <Dialog title={`Edit ${c.first} ${c.last}`} onClose={onClose}>
    <div className="libform">
      {fld('first', 'First name')}{fld('last', 'Last name')}
      {fld('company', 'Company')}{fld('job', 'Role')}
      {fld('city', 'City')}{fld('state', 'State')}
      {fld('phone', 'Phone')}{fld('backup', 'Backup phone')}
      {fld('linkedin', 'LinkedIn', true)}
      {fld('givenTo', 'Given to')}{fld('givenAt', 'Date given', false, 'date')}
      {fld('addedAt', 'Date uploaded', false, 'date')}
      <label className="libfld wide"><span>Notes</span><textarea className="input" rows={3} autoFocus={focus === 'notes'} value={f.notes ?? ''} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} /></label>
    </div>
    {c.givenTo && <p className="hint">Given to {c.givenTo}. Changes here only change the library copy, not {c.givenTo}&rsquo;s list. Clearing &ldquo;Given to&rdquo; puts it back in the library as open.</p>}
    {bad && <p className="warnline">{bad}</p>}
    <div className="bar"><button className="btn danger" onClick={onDelete}>Delete…</button><span style={{ flex: 1 }} />
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!bad || !changed.length} onClick={() => onSave(out())}>Save</button></div>
  </Dialog>;
}

/** Fresh or Aged, with dials (George, 2026-12-21). Aged = came back from an agent. */
function KindPill({ c, now }: { c: LibraryContact; now: number }) {
  if (!isAged(c, now)) return <span className="spill mini green" title="Never given out">Fresh</span>;
  const d = c.history?.dials ?? 0;
  return <span className="spill mini amber" title={c.history ? `${c.history.reason || 'Returned'} · from ${c.history.returnedBy}` : 'Came back from an agent'}>Aged · {d} {d === 1 ? 'dial' : 'dials'}</span>;
}

/** With numbers tab: when it came into the library (back from an agent, or uploaded) and where its rest stands. */
function NumberCells({ c, now }: { c: LibraryContact; now: number }) {
  const h = c.history, up = uploadedAt(c), resting = isResting(c, now);
  return <>
    <td title={h ? `${h.reason || 'Returned'} · from ${h.returnedBy}` : undefined}>
      {h ? <><span className="strong">{md(h.returnedAt)}</span><small className="muted"> · {h.returnedBy}</small></>
        : up ? <><span>{md(up)}</span><small className="muted"> uploaded</small></> : <span className="muted">—</span>}
    </td>
    <td className="muted">{h?.lastDialed ? md(h.lastDialed) : h ? 'Never' : ''}</td>
    <td className="libkindc">{c.restUntil == null ? <span className="muted">—</span>
      : <span className={`spill mini ${resting ? 'amber' : 'grey'}`} title={resting ? 'Still resting: you can send it anyway' : 'Rest is over'}>{resting ? `Resting till ${md(c.restUntil)}` : `Ready since ${md(c.restUntil)}`}</span>}</td>
  </>;
}
