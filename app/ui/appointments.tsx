// Appointments page: the week on one screen (appointments, callbacks, follow-ups and results), what needs a result,
// and the details and actions for the one picked. Replaces the APPOINTMENTS calendar check and the sync menu.
'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { DialerKey } from '../../src/rules/engine';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { tagKind } from '../../src/rules/tags';
import styles from './calendarReview.module.css';
import { contactTz, addDays, parts, startOfDay, DAY_MS } from '../../src/rules/time';
import { notesNewestFirst } from '../../src/rules/notes';
import { apptNotes, isApptNote } from '../../src/calendar/apptNotes';
import { ApptNotes, NoteRow, NOTE_BOX } from './apptNotes';
import { LIVE, connectGoogleCalendar } from '../../src/live/supabase';
import type { GoogleCal } from '../../src/live/useGoogleCalendar';
import { calendarItems, eventFor, toIcs, type CalItem } from '../../src/calendar/events';
import { calRange, addMonths, SHOW_ALL, searchCalendar, type CalView, type CalShow, type CalHit } from '../../src/calendar/views';
import { dayLoad, wasMoved } from '../../src/calendar/capacity';
import { Capacity, Legend, type Context } from './calendarPolish';
import polish from './calendarPolish.module.css';
import { MonthGrid } from './monthGrid';
import { colorFor, kindColor, hexOf, agentColor, SLOT_HEIGHT, type ColorKind } from '../../src/calendar/colors';
import { CalSettings, Swatches } from './calSettings';
import { useTeamCalendar } from '../../src/live/useTeamCalendar';
import { TZ, TZ_ABBR, TZ_NAME, ZONE_NAME, saveText, timeOnly, localTime, Reach, SpouseLine } from './shared';
import { WeekGrid, type TeamBlock } from './weekGrid';
import { NewEvent } from './newEvent';
import { useMyEvents } from '../../src/app-store/useMyEvents';
import { eventNote } from '../../src/brief/text';
import { factsByTopic, lastCallNotes } from '../../src/brief/profile';
import { useAiBrief } from '../../src/live/useAiBrief';
import { occurrencesBetween, REPEAT_LABEL, type MyEvent, type Occurrence } from '../../src/calendar/myEvents';
import { BLOCK_MS, nextOpenings, type WorkHours } from '../../src/calendar/grid';
import { clashesAt, eventMins, holdMins, LENGTH_CHOICES, lengthLabel, type Busy } from '../../src/calendar/duration';
import { alertLabel } from '../../src/calendar/colors';
import { Dialog } from './shared';
import { addNote } from '../../src/rules/engine';
import { asWritten } from '../../src/rules/results';
import type { ResultKind, ResultInitial } from './forms';
import { holdTarget, type AmendTarget } from '../../src/rules/amend';
import { openExternal } from '../../src/live/kvStore';
import { ApptReminders } from './myReminders';
import type { RemRule } from '../../src/reminders/plan';
/** The agent's automatic reminders, shown on each booked appointment (George, 2026-12-11). */
export interface RemProps { rules: RemRule[]; sent: Record<string, number>; live: boolean; onSetup: () => void }

type D = ReturnType<typeof useDialer>;
export type OnResult = (kind: ResultKind, id: string, extra?: { amend?: AmendTarget; initial?: ResultInitial }) => void;

/** The saved result behind a card, if it is one: sold, presented (or its follow-up), or a no-show. */
function resultTarget(it: Pick<CalItem, 'key' | 'kind'>): AmendTarget | null {
  const i = Number(it.key.slice(1));
  if (it.kind === 'sold') return { from: 'sold', index: i };
  if (it.kind === 'presented' || it.kind === 'followup') return { from: 'presented', index: i };
  if (it.kind === 'noshow') return { from: 'noshow', index: i };
  return null;
}
/** The contact for a card; for a sale or no-sale whose contact is gone (Production Desk), a stand-in from the record. */
export function contactFor(d: D, it: Pick<CalItem, 'contactId' | 'key' | 'kind'>): Contact | undefined {
  const c = d.byId.get(it.contactId); if (c) return c;
  const t = resultTarget(it);
  const w = t?.from === 'sold' ? d.sales[t.index]?.who : t?.from === 'presented' ? d.noSales[t.index]?.who : undefined;
  return w ? ({ id: it.contactId, first: w.first, last: w.last, phone: w.phone, backup: '', company: w.company, job: '', list: w.list,
    city: '', state: '', tag: '', notes: '', zone: '' } as unknown as Contact) : undefined;
}
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const dayHead = fmt({ weekday: 'short' }), dayNum = fmt({ month: 'short', day: 'numeric' }), longDay = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const whenFull = fmt({ weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// callbacks get their own pink so they don't look like "Did they show?" or "Confirm" (George, 2026-12-20)
const TONE: Record<CalItem['kind'], string> = { appt: 'blue', callback: 'cb', followup: 'grey', sold: 'green', presented: 'violet', noshow: 'red' };
const pillTone = (it: CalItem) => it.kind === 'appt' ? (it.label === 'Confirmed' ? 'teal' : it.label === 'Booked' ? 'blue' : 'amber') : TONE[it.kind];

/** "Tuesday, December 1", "Nov 30 – Dec 6", "December 2026" */
function rangeLabel(view: CalView, anchor: number, start: number, days: number[]): string {
  if (view === 'day') return longDay.format(anchor);
  if (view === 'month') return new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'long', year: 'numeric' }).format(anchor);
  return `${dayNum.format(start)} – ${dayNum.format(days[days.length - 1] ?? start)}`;
}

/** onQuoText: when the agent has Quo, reminders open the Quo text box instead of the computer's own texting app. */
export function AppointmentsPage({ requested, onRequested, rem, agent, agentName = '', d, cal, onDial, onCall, onResult, onQuoText, onText, onMail, open, onOpened, teamAgents }: { requested?:'appt'|'callback'|null;onRequested?:()=>void;rem?: RemProps; agent: string; agentName?: string; d: D; cal?: GoogleCal;
  /** Team calendar (George, 2026-12-01): the admin and team leads see their agents' appointments too. */ teamAgents?: { id: string; name: string }[]; onDial: (id: string) => void; /** Calls through Dispatch. */ onCall?: (id: string) => void; onResult: OnResult; onQuoText?: (id: string, at: number, tomorrow: boolean) => void; onText?: (id: string) => void;
  /** policy summary / no-cost benefits emails from the right-click menu (George, 2026-11-28) */ onMail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void;
  /** from Home: open this contact's appointment card (George, 2026-11-27) */ open?: { id: string; at: number | null } | null; onOpened?: () => void }) {
  // the day the calendar is looking at; Day/Week/Month/List all show around it (George, 2026-12-01: full calendar)
  const [moreTools,setMoreTools]=useState(false);
  const [anchor, setAnchor] = useState(() => startOfDay(d.now, TZ));
  const [sel, setSel] = useState<string | null>(null);
  const pickBlock=(key:string)=>{
    setSel(key);
    if(window.matchMedia('(max-width: 1180px)').matches)
      requestAnimationFrame(()=>document.querySelector('#schedule-view .adetail')?.scrollIntoView({block:'start'}));
  };
  const mine = useMyEvents(agent);
  const [creating, setCreating] = useState<{ at: number; initialKind?:'appt'|'callback'; edit?: Occurrence; copy?: MyEvent; len?: number } | null>(null);
  // colors and look, saved with the agent's own events (src/calendar/colors.ts)
  const look = mine.look;
  const paint = (key: string, kind: string, own?: string) => colorFor(look, kind as ColorKind, key, own);
  const [setOpen, setSetOpen] = useState(false);
  const today = startOfDay(d.now, TZ);
  // Day, Week (hours, 30-minute blocks, drag to move), Month, or the list of cards. Remembered per computer.
  const [view, setView] = useState<CalView>('grid');
  const [show, setShow] = useState<CalShow>(SHOW_ALL);
  useEffect(() => { try {
    const v = localStorage.getItem('dispatch-appt-view'); if (v === 'list' || v === 'day' || v === 'month') setView(v);
    const s = JSON.parse(localStorage.getItem('dispatch-cal-show') ?? 'null'); if (s && typeof s === 'object') setShow({ ...SHOW_ALL, ...s });
  } catch { /* */ } }, []);
  const pickView = (v: CalView) => { setView(v); try { localStorage.setItem('dispatch-appt-view', v); } catch { /* */ } };
  const toggle = (k: keyof CalShow) => setShow(s => { const n = { ...s, [k]: !s[k] }; try { localStorage.setItem('dispatch-cal-show', JSON.stringify(n)); } catch { /* */ } return n; });
  const firstDay = look.weekStart ?? 1;
  const { start, end, days: allDays } = useMemo(()=>calRange(view, anchor, TZ, firstDay),[view,anchor,firstDay]);
  // the team calendar: other agents' appointments and callbacks in their own colors (admin and team leads)
  const others = (teamAgents ?? []).filter(a => a.id !== agent);
  const teamOn = show.team && others.length > 0;
  const tcal = useTeamCalendar(teamOn ? others.map(a => a.id) : [], start, end);
  const [hideAgents, setHideAgents] = useState<string[]>([]);
  const agentHex = (id: string) => agentColor(look, others.map(a => a.id), id);
  const teamBlocks: TeamBlock[] = teamOn ? tcal.rows.filter(r => !hideAgents.includes(r.a)).map(r => {
    const who = others.find(a => a.id === r.a)?.name ?? r.a;
    return { key: `t${r.a}:${r.id}`, at: r.at, mins: r.m ?? (r.k === 'appt' ? 30 : 10), name: `${who}: ${r.n}`, company: r.co, label: r.k === 'appt' ? `${who}'s appointment` : `${who}'s callback`, color: agentHex(r.a) };
  }) : [];
  const [q, setQ] = useState('');
  const [showPop, setShowPop] = useState(false);
  const [focusHit, setFocusHit] = useState<CalHit | null>(null);
  const days = view === 'grid' && !show.weekends ? allDays.filter(t => parts(t, TZ).wd % 6 !== 0) : allDays;
  /** Previous/next: a day, a week or a month at a time. */
  const step = (n: number) => setAnchor(a => view === 'day' ? addDays(a, n, TZ) : view === 'month' ? addMonths(a, n, TZ) : addDays(a, 7 * n, TZ));
  const goDay = (t: number, v?: CalView) => { setAnchor(startOfDay(t, TZ)); if (v) pickView(v); };

  const items = useMemo(() => calendarItems(d.contacts, d.sales, d.noSales, d.log, start, end, d.now, TZ)
    .filter(it => show.callbacks || it.kind !== 'callback').filter(it => show.results || !['sold', 'presented', 'noshow', 'followup'].includes(it.kind)),
    [d.contacts, d.sales, d.noSales, d.log, start, end, d.now, show.callbacks, show.results]);
  // opened from Home: go to that week and pick the contact's appointment (or whatever they have that week)
  useEffect(() => {
    if (!open) return;
    const at = open.at ?? d.now;
    if (at < start || at >= end) { setAnchor(startOfDay(at, TZ)); return; }
    const mineHere = items.filter(it => it.contactId === open.id);
    const it = mineHere.find(x => x.kind === 'appt') ?? mineHere.sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (it) setSel(it.key);
    onOpened?.();
  }, [open, start, items]); // eslint-disable-line react-hooks/exhaustive-deps
  const byDay = days.map(t => items.filter(it => it.at >= t && it.at < addDays(t, 1, TZ)));
  const picked = items.find(it => it.key === sel) ?? null;
  const c = picked ? contactFor(d, picked) : undefined;

  // what still needs a result or a time, from any week
  const needs = useMemo(() => d.contacts.filter(x => {
    const k = tagKind(x.tag);
    return (k === 'scheduled' && (x.callAt == null || x.callAt < today)) || k === 'calledInto';
  }), [d.contacts, today]);

  const held = items.filter(it => it.kind === 'sold' || it.kind === 'presented').length;
  const noShows = items.filter(it => it.kind === 'noshow').length;
  const upcoming = items.filter(it => it.kind === 'appt' && it.at >= d.now);
  const stats: [string, string | number, string][] = [
    ['Booked ahead', upcoming.length, 'blue'],
    ['Confirmed', upcoming.filter(it => it.label === 'Confirmed').length, ''],
    ['Callbacks', items.filter(it => it.kind === 'callback').length, 'amber'],
    ['Showed', held, ''],
    ['No-shows', noShows, ''],
    ['Show rate', held + noShows ? Math.round(100 * held / (held + noShows)) + '%' : '—', 'green'],
    ['Sold', items.filter(it => it.kind === 'sold').length, 'green'],
  ];

  // Only booked appointments and callbacks can be dragged, and only while they're still open.
  const canMove = (it: CalItem) => {
    const x = d.byId.get(it.contactId); if (!x) return false;
    if (x.callAt !== it.at || it.label === 'Called into') return false;
    const k = tagKind(x.tag);
    return (it.kind === 'appt' && k === 'scheduled') || (it.kind === 'callback' && k === 'callback');
  };
  const [proposal, propose] = useState<{ it: CalItem; at: number; mins?: number } | null>(null);
  const previewMove = (it: CalItem, at: number | null) => {
    if (at === null) return d.say('That local time does not exist on this day. Choose another time.', 'warn');
    if (at === it.at || !canMove(it)) return;
    if (at < d.now) return d.say('Choose a time still ahead.', 'warn');
    propose({ it, at });
  };
  const moveTo = (it: CalItem, at: number) => {
    const x = d.byId.get(it.contactId); if (!x || !canMove(it)) return;
    if (at < d.now) return d.say('That time has already passed. Drop it on a time still ahead.', 'warn');
    setSel(it.key);
    // calendar engine (2026-12-21): the move is checked against the contact as it is when it lands (it.at = what this
    // screen showed), and the length the agent set goes with it
    d.rebook(x.id, it.kind === 'appt' ? 'appt' : 'callback', { at }, it.at);
  };
  /** Stretch (grid) or pick a length (detail panel, phones). */
  const resizeTo = (it: CalItem, mins: number, sure = false) => {
    const x = d.byId.get(it.contactId); if (!x || !canMove(it)) return;
    setSel(it.key);
    // a longer booking that now runs into something else asks first, like a move does (Codex review of PR #22)
    if (!sure && mins > (it.mins ?? 30) && clashesAt(busyFor(it.contactId), it.at, mins * 60_000).length) return propose({ it, at: it.at, mins });
    d.rebook(x.id, it.kind === 'appt' ? 'appt' : 'callback', { mins }, it.at);
  };

  // The agent's own Google Calendar events (busy, read only), when Google Calendar is connected.
  const gEvents = useMemo(() => show.google ? (cal?.others ?? []).filter(e => !e.allDay) : [], [cal?.others, show.google]);
  const gBusy = gEvents.map(e => ({ start: e.start, len: Math.max(BLOCK_MS, e.end - e.start) }));
  const pickedG = sel?.startsWith('g') ? gEvents.find(e => 'g' + e.id === sel) : undefined;
  // Own events, with repeats spread out: this week for the calendar, the next two weeks for openings and clashes.
  const occ = useMemo(() => occurrencesBetween(mine.events, start, end, TZ), [mine.events, start, end]);
  const context = useMemo(() => {
    const map=new Map<string,Context>();
    for(const it of items){
      const person=d.byId.get(it.contactId);
      if(!person)continue;
      const notes=person.notes || '';
      map.set(it.key,{moved:it.kind==='appt' && wasMoved(notes,it.at,TZ),
        place:[person.city,person.state].filter(Boolean).join(', '),
        own:apptNotes(notes)[0]?.text.slice(0,180),
        note:lastCallNotes(notes)?.text.slice(0,180)});
    }
    return map;
  },[items,d.byId]);
  const loads=useMemo(()=>{
    if(view==='month'||view==='list')return [];
    const busy=occ.filter(e=>!e.allDay).map(e=>({start:e.start,end:e.start+e.mins*60000}));
    for(const g of cal?.others??[])if(!g.allDay)busy.push({start:g.start,end:g.end});
    for(const x of d.contacts)if(x.callAt!=null && ['scheduled','callback'].includes(tagKind(x.tag)))
      busy.push({start:x.callAt,end:x.callAt+holdMins(x)*60000});
    return allDays.filter(t=>view!=='grid'||show.weekends||parts(t,TZ).wd%6!==0)
      .map(t=>dayLoad(t,d.now,TZ,mine.hours,busy,items));
  },[view,occ,cal?.others,d.contacts,d.now,mine.hours,items,allDays,show.weekends]);
  const hits = useMemo(() => searchCalendar(q, d.contacts, mine.events, d.now), [q, d.contacts, mine.events, d.now]);
  // a search result picked: select it once its day is on screen
  useEffect(() => {
    if (!focusHit) return;
    const key = focusHit.kind === 'event' ? (occ.find(o => o.id === focusHit.id) ? 'm' + focusHit.id : null)
      : items.find(it => it.contactId === focusHit.id && Math.abs(it.at - focusHit.at) < 60_000)?.key ?? null;
    if (key) { setSel(key); setFocusHit(null); }
  }, [focusHit, items, occ]);
  // keyboard: T today, ← → previous/next, D W M L views (not while typing or with a window open)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.modal-bg')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === 't') setAnchor(today);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (key === 'd') pickView('day'); else if (key === 'w') pickView('grid'); else if (key === 'm') pickView('month'); else if (key === 'l') pickView('list');
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  const soon = useMemo(() => occurrencesBetween(mine.events.filter(e => !e.allDay), d.now - DAY_MS, d.now + 15 * DAY_MS, TZ), [mine.events, d.now]);
  // Open times inside the agent's working hours (George, 2026-11-26): New event starts at the first one, and
  // "Next 3 openings" lists three to offer a contact on the call.
  const openings = (n: number) => {
    // each booking holds its own length (calendar engine, 2026-12-21; 30 minutes when none was set, as before)
    const taken = d.contacts.filter(x => x.callAt != null && x.callAt + holdMins(x) * 60_000 > d.now && (tagKind(x.tag) === 'scheduled' || tagKind(x.tag) === 'callback'))
      .map(x => ({ start: x.callAt!, len: holdMins(x) * 60_000 }));
    return nextOpenings(n, d.now, mine.hours, [], [...taken, ...soon.map(e => ({ start: e.start, len: e.mins * 60_000 })), ...gBusy], t => startOfDay(t, TZ), t => parts(t, TZ).wd);
  };
  const nextOpen = () => openings(1)[0] ?? startOfDay(d.now, TZ) + DAY_MS + mine.hours.start * 60_000;
  useEffect(()=>{
    if (requested) {setCreating({at:nextOpen(),initialKind:requested});onRequested?.();}
  },[requested,onRequested,nextOpen]);
  const [showOpen, setShowOpen] = useState(false);
  const [editHours, setEditHours] = useState(false);
  /** Everything else on the agent's calendar, to check a moved or longer booking against. */
  const busyFor = (skip: string): Busy[] => {
    const busy: Busy[] = [];
    for (const x of d.contacts) {
      if (x.id !== skip && x.callAt != null && ['scheduled','callback'].includes(tagKind(x.tag)))
        busy.push({start:x.callAt,end:x.callAt+holdMins(x)*60_000,label:'Appointment or callback'});
    }
    for (const o of occ) busy.push({start:o.start,end:o.start+o.mins*60000,label:'Personal event'});
    for (const g of cal?.others ?? []) if (!g.allDay) busy.push({start:g.start,end:g.end,label:'Google Calendar'});
    return busy;
  };
  // Suggest only times in this visible day. Never book until the agent confirms.
  const review = useMemo(() => {
    if (!proposal) return null;
    const {at,it} = proposal;
    const busy = busyFor(it.contactId);
    const len = (proposal.mins ?? it.mins ?? 30)*60_000;   // the whole booking (at its new length), not just its first half hour
    const clashes = (t:number) => clashesAt(busy, t, len);
    const conflicts = clashes(at);
    const available:number[] = [];
    const {start:open,end:close,days:workdays} = mine.hours;
    const day = startOfDay(at,TZ);
    const dayEnd = addDays(day,1,TZ);
    const inHours = (t:number) => {
      const p = parts(t,TZ), minute = p.h*60+p.mi;
      return workdays.includes(p.wd) && minute>=open && minute+len/60000<=close;
    };
    const outside = !inHours(at);
    if ((conflicts.length || outside) && proposal.mins == null) {
      for (let t=day; t+len<=dayEnd; t+=BLOCK_MS) {
        if (t>=start && t+len<=end && t>d.now && t!==it.at && inHours(t) && !clashes(t).length) available.push(t);
      }
      available.sort((a,b)=>Math.abs(a-at)-Math.abs(b-at)||a-b);
    }
    const person = d.byId.get(it.contactId);
    const zone = person?.zone && ZONE_NAME[person.zone] ? contactTz(person) : null;
    const local = zone && zone!==TZ ? new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(at) : null;
    return {conflicts, outside, local, alternatives:available.slice(0,3)};
  },[proposal,d.contacts,d.byId,d.now,occ,cal?.others,mine.hours,start,end]);
  const overlap = !!review?.conflicts.length;
  const pickedMine = sel?.startsWith('m') ? occ.find(e => 'm' + e.id === sel) : undefined;
  const seriesOf = (o: Occurrence) => mine.events.find(e => e.id === o.seriesId);
  const moveMine = (id: string, at: number) => {
    const o = occ.find(e => e.id === id); if (!o) return;
    if (o.repeat) { mine.moveOne(o, at); setSel(null); d.say(`Moved this one to ${whenFull.format(at)}. The other repeats stay put.`); }
    else { mine.move(id, at); setSel('m' + id); d.say(`Moved to ${whenFull.format(at)}.`); }
  };
  const resizeMine = (id: string, mins: number) => {
    const o = occ.find(e => e.id === id); if (!o) return;
    if (o.repeat) { mine.resizeOne(o, mins); setSel(null); } else { mine.update(id, { mins }); setSel('m' + id); }
    d.say(`Now ${mins < 60 ? `${mins} minutes` : `${mins / 60} hour${mins === 60 ? '' : 's'}`}${o.repeat ? ' (just this one)' : ''}.`);
  };

  // Delete (George, 2026-11-26): your own events go away (with Undo); a contact's appointment or callback is
  // cancelled, which puts them back in the calling list with a note. Undo for those is the usual Undo at the bottom.
  const [undoMine, setUndoMine] = useState<{ text: string; undo: () => void } | null>(null);
  const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  /** A repeating event: `all` deletes every repeat, otherwise just this one. */
  const deleteMine = (o: Occurrence, all = false) => {
    setSel(null);
    if (o.repeat && !all) { mine.skipOne(o); setUndoMine({ text: `Deleted “${o.title}” on ${whenFull.format(o.start)}.`, undo: () => mine.unskip(o) }); d.say(`Deleted this “${o.title}”. The other repeats stay.`); return; }
    const s = seriesOf(o); if (!s) return;
    mine.remove(s.id); setUndoMine({ text: `Deleted “${s.title}”${s.repeat ? ' and all its repeats' : ''}.`, undo: () => { const { id: _id, ...rest } = s; mine.add(rest); } });
    d.say(`Deleted “${s.title}”${s.repeat ? ' and all its repeats' : ''}.`);
  };
  /** Paint one block its own color (right-click menu or the details panel); `undefined` goes back to its kind's color. */
  const colorOne = (key: string, color: string | undefined) => {
    if (key.startsWith('m')) { const o = occ.find(e => 'm' + e.id === key); if (o) mine.update(o.seriesId, { color }); return; }
    mine.setLook(l => { const ev = { ...(l.events ?? {}) }; if (color) ev[key] = color as never; else delete ev[key]; return { ...l, events: ev }; });
  };
  const duplicate = (o: Occurrence) => { const s = seriesOf(o); setCreating({ at: o.start, copy: { ...(s ?? o), start: o.start, meetLink: undefined } }); };
  const saveMine = (e: Omit<MyEvent, 'id'>) => {
    const o = creating?.edit;
    if (!o) { mine.add(e); d.say(`Added “${e.title}” on ${whenFull.format(e.start)}${e.repeat ? `, ${REPEAT_LABEL[e.repeat].toLowerCase()}` : ''}.`); return; }
    const s = seriesOf(o);
    if (s?.repeat && e.repeat) {   // a series: keep its first date, shift its time (or day) by however much this one moved
      const delta = e.start - o.start;
      mine.update(s.id, { ...e, start: s.start + delta, skip: delta ? [] : s.skip });
    } else mine.update(o.seriesId, { ...e, skip: undefined });
    d.say(`Saved “${e.title}”.`);
  };
  const cancelItem = (it: CalItem) => {
    const x = d.byId.get(it.contactId); if (!x || !canMove(it)) return;
    const what = it.kind === 'appt' ? 'Appointment' : 'Callback';
    d.batch(`Cancel ${what.toLowerCase()}`, { changed: [{ ...x, tag: '', callAt: null, confirmedAt: null,
      notes: addNote(x.notes, `${fmt({ month: 'numeric', day: 'numeric' }).format(d.now)}: ${what} for ${whenFull.format(it.at)} cancelled`) }] },
      `${x.first} ${x.last}: ${what.toLowerCase()} cancelled. They're back in your calling list.`);
    setSel(null);
  };
  // Delete or Backspace removes whatever is picked on the calendar (not while typing)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenu(null); return; }
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || creating || !sel) return;
      const tag = (e.target as HTMLElement)?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (pickedMine) { e.preventDefault(); deleteMine(pickedMine); return; }
      const it = items.find(x => x.key === sel);
      if (it && canMove(it)) { e.preventDefault(); cancelItem(it); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const downloadWeek = () => {
    const evs = d.contacts.filter(x => x.callAt != null && x.callAt >= Math.max(start, d.now) && x.callAt < end
      && (tagKind(x.tag) === 'scheduled' || tagKind(x.tag) === 'callback'))
      .map(x => ({ ...eventFor(x, tagKind(x.tag) === 'scheduled' ? 'appt' : 'callback', x.callAt!, { email: x.email, note: eventNote(x, d.now, !!x.email?.trim()) }), uid: `${x.id}-${x.callAt}` }));
    if (!evs.length) return d.say('Nothing upcoming this week to add.', 'warn');
    saveText(`appointments-${dayNum.format(start).replace(' ', '-')}.ics`, toIcs(evs, Date.now()), 'text/calendar');
  };

  return (
    <div className={`apptpage ${polish.page}`}>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">{longDay.format(d.now)}</div>
          <h1>Appointments</h1>
          <p className="lede">Your week: appointments, callbacks and follow-ups, with results as they come in.</p>
        </div>
        <div className="strip s7">{stats.map(([k, v, tone]) => <div className="cell" key={k}><span>{k}</span><b className={tone}>{v}</b></div>)}</div>
      </section>

      <div className={`weekbar ${polish.tools}`} data-expanded={moreTools}>
        <div className="seg mini">
          <button onClick={() => step(-1)} aria-label="Previous" title="Previous (←)">‹</button>
          <button className={anchor === today ? 'on' : ''} onClick={() => setAnchor(today)} title="Today (T)">Today</button>
          <button onClick={() => step(1)} aria-label="Next" title="Next (→)">›</button>
        </div>
        <b className="wk">{rangeLabel(view, anchor, start, days)}</b>
        <input type="date" aria-label="Go to a date" title="Go to a date" value={new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(anchor)}
          onChange={e => { const [y, m, dd] = e.target.value.split('-').map(Number); if (y && m && dd) setAnchor(startOfDay(Date.UTC(y, m - 1, dd, 17), TZ)); }} />
        <div className="seg mini" role="tablist" aria-label="View">
          {([['day', 'Day', 'D'], ['grid', 'Week', 'W'], ['month', 'Month', 'M'], ['list', 'List', 'L']] as [CalView, string, string][]).map(([v, l, k]) =>
            <button key={v} className={view === v ? 'on' : ''} onClick={() => pickView(v)} title={`${l} (${k})`}>{l}</button>)}
        </div>
        <button type="button" className={`btn ${polish.mobile}`} aria-expanded={moreTools} onClick={()=>setMoreTools(v=>!v)}>{moreTools?'Fewer tools':'More tools'}</button>
        <span className="calsearch">
          <input type="search" placeholder="Search calendar" aria-label="Search calendar" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ(''); }} />
          {hits.length > 0 && <div className="calhits">{hits.map(h => <button key={h.kind + h.id + h.at} onClick={() => { setQ(''); goDay(h.at, view === 'month' || view === 'list' ? 'day' : undefined); setSel(h.kind === 'event' ? null : null); setFocusHit(h); }}>
            <b>{h.title}</b><small>{whenFull.format(h.at)} · {h.kind === 'appt' ? 'Appointment' : h.kind === 'callback' ? 'Callback' : 'Your event'}{h.sub && h.kind !== 'event' ? ` · ${h.sub}` : ''}</small></button>)}</div>}
          {q.trim().length >= 2 && !hits.length && <div className="calhits"><p className="hint pad">Nothing matches.</p></div>}
        </span>
        <span className="calshow">
          <button className="btn" onClick={() => setShowPop(s => !s)} aria-expanded={showPop}>Show ▾</button>
          {showPop && <div className="pop" onMouseLeave={() => setShowPop(false)}>
            {([['google', 'Google Calendar events'], ['callbacks', 'Callbacks'], ['results', 'Results (sold, presented, no-shows)'], ['weekends', 'Weekends (Week view)'],
              ...(others.length ? [['team', 'Team calendar (your agents’ appointments)']] : [])] as [keyof CalShow, string][]).map(([k, l]) =>
              <label key={k}><input type="checkbox" checked={show[k]} onChange={() => toggle(k)} /> {l}</label>)}
          </div>}
        </span>
        <span className="calset">
          <button className="btn" onClick={() => setSetOpen(o => !o)} aria-expanded={setOpen} title="Colors, look, reminders and your booking link">Colors &amp; settings</button>
          {setOpen && <CalSettings look={look} setLook={mine.setLook} booking={mine.booking} setBooking={mine.setBooking} agents={teamOn ? others : []} onClose={() => setSetOpen(false)}
            onCopied={() => d.say('Booking link copied. Paste it into a text or email.')} />}
        </span>
        <button className="btn primary" onClick={() => setCreating({ at: nextOpen() })}>+ New event</button>
        <span className="openwrap">
          <button className="btn" onClick={() => setShowOpen(o => !o)} aria-expanded={showOpen}>Next 3 openings</button>
          {showOpen && <OpeningsPop times={openings(3)} hours={mine.hours} onClose={() => setShowOpen(false)} onPick={t => { setShowOpen(false); setCreating({ at: t }); }}
            onHours={() => { setShowOpen(false); setEditHours(true); }} onCopied={() => d.say('Copied. Paste it into a text, or read it out.')} />}
        </span>
        <span className="grow" />
        {LIVE && cal ? <GcalStatus cal={cal} /> : <span className="gcal" title="In the live app, appointments go on your Google Calendar automatically.">Google Calendar: live app only</span>}
        {(!LIVE || cal?.status !== 'connected') && <button className="btn" onClick={downloadWeek}>Add week to my calendar</button>}
      </div>

      {teamOn && <div className="teamlegend panel">{tcal.error ? <span className="warnline">Team calendar: {tcal.error}</span> : tcal.loading && !tcal.rows.length ? <span className="hint">Loading the team calendar…</span> : null}
        {others.map(a => <label key={a.id} title={`Show ${a.name}'s appointments and callbacks`}><input type="checkbox" checked={!hideAgents.includes(a.id)}
          onChange={() => setHideAgents(h => h.includes(a.id) ? h.filter(x => x !== a.id) : [...h, a.id])} /><i style={{ ['--sw' as string]: agentHex(a.id) }} />{a.name}</label>)}</div>}
      {view!=='list' && <Legend/>}
      <main id="schedule-view" className={`apptwork ${polish.workspace}`}>
        {view === 'month' ? <MonthGrid key={start} context={context} canMove={canMove} onMove={previewMove} days={days} month={calRange('month', anchor, TZ, firstDay).month!.m} items={items} mine={occ} outside={gEvents} team={teamBlocks} firstDay={firstDay} today={today} sel={sel} onPick={pickBlock}
          onSlot={t => t < today ? d.say('That day has passed. Pick a day still ahead.', 'warn') : setCreating({ at: Math.max(t + mine.hours.start * 60_000, Math.ceil(d.now / BLOCK_MS) * BLOCK_MS) })}
          onDay={t => goDay(t, 'day')} paint={paint} nameOf={it => { const x = contactFor(d, it); return { name: x ? `${x.first} ${x.last}` : 'Deleted contact', company: x?.company ?? '' }; }} />
        : view === 'grid' || view === 'day' ? <WeekGrid context={context} loads={loads} onDay={t=>goDay(t,"day")} key={view + start + (look.density ?? '')} days={days} items={items} mine={occ} outside={gEvents} team={teamBlocks} hours={mine.hours} onResizeMine={resizeMine} onResize={resizeTo} onMoveMine={moveMine}
          onMenu={(key, x, y) => setMenu({ key, x, y })} paint={paint} slotPx={SLOT_HEIGHT[look.density ?? 'comfy']} solid={look.style === 'solid'}
          onSlot={(at, len) => at < d.now - BLOCK_MS ? d.say('That time has passed. Pick a time still ahead.', 'warn') : setCreating({ at, len })} today={today} now={d.now} sel={sel} onPick={pickBlock} canMove={canMove} onMove={previewMove}
          tone={pillTone} nameOf={it => { const x = contactFor(d, it); return { name: x ? `${x.first} ${x.last}` : 'Deleted contact', company: x?.company ?? '' }; }} /> :
        <section className="panel week">
          {days.map((t, i) => {
            const isToday = t === today, past = t < today;
            return (
              <div key={t} className={`wday ${isToday ? 'today' : ''} ${past ? 'past' : ''} ${byDay[i].length ? '' : 'blank'}`}>
                <div className="wh"><span>{dayHead.format(t)}</span><b>{parts(t, TZ).d}</b>{isToday && <em>Today</em>}</div>
                {byDay[i].map(it => {
                  const x = contactFor(d, it);
                  return (
                    <button key={it.key} className={`ev ${it.kind} ${sel === it.key ? 'on' : ''}`} onClick={() => setSel(it.key)} style={{ ['--ev' as string]: paint(it.key, it.kind === 'appt' && it.label === 'Confirmed' ? 'confirmed' : it.kind) }}>
                      <span className="t">{it.allDay ? 'Any time' : timeOnly(it.at)}</span>
                      <span className="n">{x ? `${x.first} ${x.last}` : 'Deleted contact'}</span>
                      <span className="co">{x?.company}</span>
                      <span className={`spill ${pillTone(it)}`}>{it.label}</span>
                    </button>
                  );
                })}
                {!byDay[i].length && <p className="none">Nothing</p>}
              </div>
            );
          })}
        </section>}

        <aside className="apptside">
          {sel && <button className={`btn ${polish.back}`} onClick={()=>{setSel(null);document.getElementById("schedule-view")?.scrollIntoView({block:"start"})}}>↑ Back to calendar</button>}
          <section className="panel adetail">
            {pickedG ? <div className="pad16"><div className="eyebrow">Google Calendar</div><h2 className="dn">{pickedG.title}</h2>
                <dl className="dl"><dt>When</dt><dd>{whenFull.format(pickedG.start)} – {timeOnly(pickedG.end)} {TZ_ABBR}</dd></dl>
                <p className="hint">From your Google Calendar. Shown here as busy time; change it in Google Calendar.</p></div>
              : pickedMine ? <MineDetail e={pickedMine} onEdit={() => setCreating({ at: pickedMine.start, edit: pickedMine })} onCopy={() => duplicate(pickedMine)}
                color={pickedMine.color} kindHex={hexOf(kindColor(look, 'mine'))} onColor={c2 => colorOne('m' + pickedMine.id, c2)}
                onDelete={all => deleteMine(pickedMine, all)} />
              : sel?.startsWith('t') ? (() => { const tb = teamBlocks.find(b => b.key === sel); return tb ? <div className="pad16"><div className="eyebrow">Team calendar</div><h2 className="dn">{tb.name}</h2>
                <dl className="dl"><dt>When</dt><dd>{whenFull.format(tb.at)} {TZ_ABBR}</dd>{tb.company && <><dt>Company</dt><dd>{tb.company}</dd></>}<dt>What</dt><dd>{tb.label}</dd></dl>
                <p className="hint">To change it, use View as to open their Dispatch.</p></div> : null; })()
              : picked && c ? <Detail key={picked.key} rem={rem} agentName={agentName} onMail={onMail} it={picked} c={c} d={d} onDial={onDial} onCall={onCall} onResult={onResult} onQuoText={onQuoText} onText={onText} onCancel={canMove(picked) ? () => cancelItem(picked) : undefined} onLength={canMove(picked) ? mins => resizeTo(picked, mins) : undefined}
                color={look.events?.[picked.key]} kindHex={paint('', picked.kind === 'appt' && picked.label === 'Confirmed' ? 'confirmed' : picked.kind)} onColor={c2 => colorOne(picked.key, c2)} />
              : <div className="pad16">{undoMine && <p className="undoline">{undoMine.text} <button className="linkish" onClick={() => { undoMine.undo(); setUndoMine(null); }}>Undo</button></p>}<div className="eyebrow">Details</div><p className="hint">Pick anything on the week to see the contact, confirm it, or record how it went.{view === 'grid' ? ' Drag a block to a new time. Click open time to book a contact there or block it off for yourself.' : ''}</p></div>}
          </section>
          <Capacity loads={loads} today={today} open={t=>{goDay(t,"day"); document.getElementById("schedule-view")?.scrollIntoView()}}/>
          <section className="panel needs2">
            <div className="ph"><h2>Needs a result</h2><span>{needs.length}</span></div>
            {needs.map(x => {
              const ci = tagKind(x.tag) === 'calledInto';
              return (
                <div className="aline" key={x.id}>
                  <span className="at">{x.callAt ? fmt({ month: 'numeric', day: 'numeric' }).format(x.callAt) : '—'}</span>
                  <button className="an" onClick={() => onDial(x.id)}>{x.first} {x.last}</button>
                  <span className={`spill ${ci ? 'blue' : x.callAt == null ? 'red' : 'amber'}`}>{ci ? 'Called into' : x.callAt == null ? 'No time' : 'Did they show?'}</span>
                  <span className="aacts show">
                    <button onClick={() => onResult('sold', x.id)}>Sold</button>
                    <button onClick={() => onResult('presented', x.id)}>Presented</button>
                    <button onClick={() => d.outcome(x.id, 'noshow')}>No-show</button>
                    {!ci && <button onClick={() => onResult('reschedule', x.id)}>{x.callAt == null ? 'Set time' : 'Move'}</button>}
                  </span>
                </div>
              );
            })}
            {!needs.length && <p className="hint pad16">All caught up.</p>}
          </section>
        </aside>
      </main>
      {menu && <BlockMenu at={menu} onClose={() => setMenu(null)}
        color={menu.key.startsWith('t') ? undefined : { current: menu.key.startsWith('m') ? occ.find(e => 'm' + e.id === menu.key)?.color : look.events?.[menu.key],
          onPick: c2 => colorOne(menu.key, c2) }} entries={(() => {
        const ev = occ.find(e => 'm' + e.id === menu.key), it = items.find(x => x.key === menu.key), x = it ? d.byId.get(it.contactId) : undefined;
        const phone = x ? (x.phone || x.backup).replace(/[^\d+]/g, '') : '';
        if (ev) return ev.repeat ? [['Edit every repeat', () => setCreating({ at: ev.start, edit: ev })], ['Duplicate', () => duplicate(ev)], ['Delete this one', () => deleteMine(ev), 'danger'], ['Delete all repeats', () => deleteMine(ev, true), 'danger']]
          : [['Edit', () => setCreating({ at: ev.start, edit: ev })], ['Duplicate', () => duplicate(ev)], ['Delete', () => deleteMine(ev), 'danger']];
        if (!it || !x) return [];
        const open = canMove(it);
        return [
          ...(phone ? [['Call', () => onCall ? onCall(x.id) : openExternal(`tel:${phone}`)], ['Text', () => onText ? onText(x.id) : openExternal(`sms:${phone}`)]] : []),
          ...(it.kind === 'appt' && open && it.at >= d.now && it.label !== 'Confirmed' ? [['Mark confirmed', () => d.confirm(x.id)]] : []),
          ...(open ? [['Move…', () => onResult('reschedule', x.id)]] : []),
          ['Add a note', () => { setSel(it.key); setTimeout(() => document.getElementById(NOTE_BOX)?.focus(), 60); }],
          ['Open in dialer', () => onDial(x.id)],
          ...(onMail ? [['Email meeting introduction…', () => onMail(x, 'intro')], ['Email meeting overview…', () => onMail(x, 'meeting')], ['Email policy summary…', () => onMail(x, 'sale')], ['Email no-cost benefits…', () => onMail(x, 'nosale')], ['Health questions…', () => onMail(x, 'health')], ['Fill questionnaires…', () => onMail(x, 'forms')], ['Cash value…', () => onMail(x, 'cv')]] : []),
          ...(open ? [[it.kind === 'appt' ? 'Cancel appointment' : 'Remove callback', () => cancelItem(it), 'danger']] : []),
        ] as [string, () => void, string?][];
      })()} />}
      {creating && <NewEvent initialKind={creating.initialKind} at={creating.at} edit={creating.edit} copy={creating.copy} len={creating.len} kindColor={hexOf(kindColor(look, 'mine'))} contacts={d.contacts}
        clash={(at, mins, skip) => {
          const end = at + mins * 60_000;
          const c2 = d.contacts.find(x => x.id !== skip && x.callAt != null && (tagKind(x.tag) === 'scheduled' || tagKind(x.tag) === 'callback') && x.callAt < end && x.callAt + holdMins(x) * 60_000 > at);
          if (c2) return `${c2.first} ${c2.last} (${tagKind(c2.tag) === 'scheduled' ? 'appointment' : 'callback'}) at ${timeOnly(c2.callAt!)}`;
          const e2 = soon.find(e => e.seriesId !== creating.edit?.seriesId && e.start < end && e.start + e.mins * 60_000 > at);
          if (e2) return `“${e2.title}” at ${timeOnly(e2.start)}`;
          const g2 = gEvents.find(e => e.start < end && e.end > at);
          return g2 ? `“${g2.title}” on your Google Calendar at ${timeOnly(g2.start)}` : '';
        }} onClose={() => setCreating(null)}
        onBook={(id, kind, at, email, note) => { d.book(id, kind, at, email, note); setSel((kind === 'appt' ? 'a' : 'c') + id); }}
        onSave={saveMine} />}
      {proposal && <Dialog title={proposal.mins != null ? 'Change length?' : proposal.it.kind === 'appt' ? 'Move appointment?' : 'Move callback?'} onClose={() => propose(null)}>
        <p><b>{d.byId.get(proposal.it.contactId)?.first} {d.byId.get(proposal.it.contactId)?.last}</b></p>
        {proposal.mins != null
          ? <dl className="dl move-summary"><dt>From</dt><dd>{lengthLabel(proposal.it.mins ?? 30)}</dd><dt>To</dt><dd>{lengthLabel(proposal.mins)}</dd></dl>
          : <dl className="dl move-summary"><dt>From</dt><dd>{whenFull.format(proposal.it.at)} {TZ_ABBR}</dd>
          <dt>To</dt><dd>{whenFull.format(proposal.at)} {TZ_ABBR}</dd></dl>}
        <div className={styles.notice} aria-live="polite">
          <strong>{timeOnly(proposal.at)} – {timeOnly(proposal.at+(proposal.mins ?? proposal.it.mins ?? 30)*60_000)} {TZ_ABBR}</strong>
          {(() => { const x = d.byId.get(proposal.it.contactId); const k = proposal.it.kind === 'appt' ? 'appt' : 'callback';
            return x && proposal.mins == null && eventMins(x, k) !== holdMins(x) ? <p>Holds {holdMins(x)} minutes here · {eventMins(x, k)}-minute Google Calendar {k === 'appt' ? 'appointment' : 'callback'}</p> : null; })()}
          {review?.local && <p>Contact’s local time · {review.local}</p>}
          {review?.outside && <p>Outside your working hours</p>}
          {review?.conflicts.map((b,i)=><p className="clash" key={i}>{b.label} overlaps · {timeOnly(b.start)} – {timeOnly(b.end)}</p>)}
          {!!review?.alternatives.length && <>
            <p>Nearby openings on the same day</p>
            <div className={styles.choices}>{review.alternatives.map(t=>
              <button key={t} className="btn sm" onClick={()=>propose({...proposal,at:t})}>{timeOnly(t)}</button>)}</div>
          </>}
        </div>
        {(!canMove(proposal.it) || proposal.at < d.now) && <p role="alert">This booking or time has changed. Cancel and select it again.</p>}
        <div className="move-actions">
          <button className="btn" autoFocus onClick={() => propose(null)}>Cancel</button>
          <button className="btn primary" disabled={!canMove(proposal.it) || proposal.at < d.now}
            onClick={() => { propose(null); if (proposal.mins != null) resizeTo(proposal.it, proposal.mins, true); else moveTo(proposal.it, proposal.at); }}>
            {proposal.mins != null ? (overlap ? 'Change anyway' : 'Change length') : overlap ? 'Move anyway' : 'Confirm move'}</button>
        </div>
      </Dialog>}
      {editHours && <HoursDialog hours={mine.hours} onClose={() => setEditHours(false)} onSave={h => { mine.setHours(h); d.say('Working hours saved.'); }} />}
    </div>
  );
}

/** Right-click menu on a calendar block. Closes on any click elsewhere or Escape. */
function BlockMenu({ at, entries, onClose, color }: { at: { x: number; y: number }; entries: [string, () => void, string?][]; onClose: () => void;
  /** Google-style color dots under the menu (George, 2026-12-01). */ color?: { current?: string; onPick: (c: string | undefined) => void } }) {
  useEffect(() => {
    // picking the block re-lays the details panel, which can scroll the page right away: ignore that first moment
    const t0 = Date.now();
    const off = (e: Event) => { if (e.type === 'scroll' && Date.now() - t0 < 400) return; onClose(); };
    window.addEventListener('pointerdown', off); window.addEventListener('scroll', off, true); window.addEventListener('resize', off);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('scroll', off, true); window.removeEventListener('resize', off); };
  }, [onClose]);
  if (!entries.length) return null;
  const x = Math.min(at.x, window.innerWidth - 220), y = Math.max(8, Math.min(at.y, window.innerHeight - entries.length * 34 - (color ? 80 : 16)));
  return <div className="ctxmenu" style={{ left: x, top: y }} role="menu" onPointerDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
    {entries.map(([label, run, tone]) => <button key={label} role="menuitem" className={tone ?? ''} onClick={() => { onClose(); run(); }}>{label}</button>)}
    {color && <div className="ctxsw"><small>Color</small><Swatches value={color.current} onPick={c => { onClose(); color.onPick(c); }} /></div>}
  </div>;
}

/** A delete link that asks once, inline (no pop-up). */
function ConfirmDelete({ label, onYes }: { label: string; onYes: () => void }) {
  const [ask, setAsk] = useState(false);
  return ask ? <span className="confdel">Sure? <button className="linkish danger" onClick={() => { setAsk(false); onYes(); }}>Yes, {label.toLowerCase()}</button>
    <button className="linkish" onClick={() => setAsk(false)}>Keep it</button></span>
    : <button className="linkish danger" onClick={() => setAsk(true)}>{label}</button>;
}

function MineDetail({ e, onEdit, onDelete, onCopy, color, kindHex, onColor }: { e: Occurrence; onEdit: () => void; onDelete: (all?: boolean) => void; onCopy: () => void;
  color?: string; kindHex: string; onColor: (c: string | undefined) => void }) {
  return <div className="pad16">
    <div className="eyebrow">My event</div>
    <h2 className="dn">{e.title}</h2>
    <dl className="dl">
      <dt>When</dt><dd>{e.allDay ? `${fmt({ weekday: 'short', month: 'numeric', day: 'numeric' }).format(e.start)}, all day` : `${whenFull.format(e.start)} – ${timeOnly(e.start + e.mins * 60_000)} ${TZ_ABBR}`}</dd>
      {e.repeat && <><dt>Repeats</dt><dd>{REPEAT_LABEL[e.repeat]}</dd></>}
      {!e.allDay && !!e.alerts?.length && <><dt>Reminders</dt><dd>{e.alerts.map(alertLabel).join(', ')}</dd></>}
      {!!e.guests?.length && <><dt>Guests</dt><dd>{e.guests.join(', ')}</dd></>}
      {e.meet && <><dt>Video</dt><dd>{e.meetLink ? <span className="meetlink"><a href={e.meetLink} target="_blank" rel="noreferrer">Join Google Meet</a>
        <button className="linkish" onClick={() => navigator.clipboard?.writeText(e.meetLink!)}>Copy link</button></span> : <span className="hint">Google Meet link comes after the next Google Calendar sync</span>}</dd></>}
      {e.note && <><dt>Note</dt><dd>{e.note}</dd></>}
    </dl>
    <div className="colorrow"><span>Color</span><Swatches value={color} def={kindHex} onPick={onColor} /></div>
    <div className="dacts"><button className="btn" onClick={onEdit}>{e.repeat ? 'Edit every repeat' : 'Edit'}</button>
      <button className="btn" onClick={onCopy}>Duplicate</button>
      <button className="btn danger" onClick={() => onDelete()}>{e.repeat ? 'Delete this one' : 'Delete'}</button>
      {e.repeat && <button className="btn danger" onClick={() => onDelete(true)}>Delete all repeats</button>}</div>
    <p className="hint">Drag it on the calendar to move it. Delete key works too.</p>
  </div>;
}

function Detail({ rem, agentName, it, c, d, onDial, onCall, onResult, onQuoText, onText, onCancel, onLength, color, kindHex, onColor, onMail }: { /** pick a length without dragging (calendar engine, 2026-12-21) */ onLength?: (mins: number) => void; rem?: RemProps; onMail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void; agentName: string; it: CalItem; c: Contact; d: D; onDial: (id: string) => void; onCall?: (id: string) => void; onResult: OnResult; onQuoText?: (id: string, at: number, tomorrow: boolean) => void; onText?: (id: string) => void; onCancel?: () => void;
  color?: string; kindHex: string; onColor: (c: string | undefined) => void }) {
  const phone = c.phone || c.backup;
  const open = tagKind(c.tag) === 'scheduled' && it.kind === 'appt';
  // a booking still open: its length shows, and can be changed (calendar engine, 2026-12-21)
  const bookKind = c.callAt === it.at && (open || (it.kind === 'callback' && tagKind(c.tag) === 'callback')) ? (it.kind === 'appt' ? 'appt' as const : 'callback' as const) : null;
  const soon = open && it.at >= d.now && it.at < startOfDay(d.now, TZ) + 2 * DAY_MS;
  const confirmed = it.label === 'Confirmed';
  const tomorrow = it.at >= startOfDay(d.now, TZ) + DAY_MS;
  const known = d.byId.has(c.id);   // a stand-in for a contact that's gone has no notes to change
  const notes = notesNewestFirst(c.notes).filter(l => !known || !isApptNote(l)).slice(0, 4);
  const saveNote = known ? (line: string, text: string | null) => d.changeNote(c.id, line, text) : undefined;
  const target = resultTarget(it);
  const ics = () => saveText(`${c.first}-${c.last}.ics`.toLowerCase(),
    toIcs([{ ...eventFor(c, it.kind === 'callback' ? 'callback' : 'appt', it.at, { email: c.email, note: eventNote(c, d.now, !!c.email?.trim()), mins: eventMins(c, it.kind === 'callback' ? 'callback' : 'appt') }), uid: `${c.id}-${it.at}` }], Date.now()), 'text/calendar');
  return (
    <div className="pad16">
      <div className="eyebrow">{it.label}{it.detail ? ' · ' + it.detail : ''}</div>
      <h2 className="dn">{c.first} {c.last}</h2>
      <p className="dsub">{[c.company, c.job].filter(Boolean).join(' — ')}</p>
      <div className="dacts reachrow"><Reach id={c.id} phone={phone} first={c.first} onText={d.byId.has(c.id) ? onText : undefined} onCall={d.byId.has(c.id) ? onCall : undefined} /></div>
      <dl className="dl">
        <dt>When</dt><dd>{it.allDay ? fmt({ weekday: 'short', month: 'numeric', day: 'numeric' }).format(it.at) : whenFull.format(it.at) + (bookKind ? ' – ' + timeOnly(it.at + eventMins(c, bookKind) * 60_000) : '') + ' ' + TZ_ABBR}
          {!it.allDay && c.zone && c.zone !== TZ_ABBR && ZONE_NAME[c.zone] ? <span className="hint"> · {localTime(c.zone, it.at)} {ZONE_NAME[c.zone]}</span> : null}</dd>
        <dt>Phone</dt><dd>{phone ? (onCall && d.byId.has(c.id) ? <button className="linkish" onClick={() => onCall(c.id)}>{phone}</button> : <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>) : <span className="hint">No number</span>}</dd>
        <dt>Where</dt><dd>{[c.city, c.state].filter(Boolean).join(', ') || '—'}</dd>
        {c.email && <><dt>Email</dt><dd>{c.email}</dd></>}
        {!!c.quals?.length && <><dt>Notes</dt><dd>{c.quals.join(' · ')}</dd></>}
        {bookKind && onLength && <><dt><label htmlFor={'len-' + c.id}>Length</label></dt><dd>
          <select id={'len-' + c.id} value={eventMins(c, bookKind)} onChange={e => onLength(+e.target.value)}>
            {[...new Set([...LENGTH_CHOICES, eventMins(c, bookKind)])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{lengthLabel(m)}</option>)}
          </select></dd></>}
      </dl>
      <SpouseLine c={c} />
      {saveNote && <ApptNotes id={c.id} notes={c.notes} onAdd={t => d.apptNote(c.id, t)} onSave={saveNote} />}
      <div className="colorrow"><span>Color</span><Swatches value={color} def={kindHex} onPick={onColor} /></div>
      {open && (
        <div className="dacts">
          {soon && !confirmed && <button className="btn primary" onClick={() => d.confirm(c.id)}>Confirmed</button>}
          {soon && phone && onQuoText && <button className="btn" onClick={() => onQuoText(c.id, it.at, !!tomorrow)}>Text reminder</button>}
          {soon && phone && !onQuoText && <a className="btn" href={`sms:${phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(`Hi ${c.first}, just a reminder about our appointment ${tomorrow ? 'tomorrow' : 'today'} at ${timeOnly(it.at)} ET. Talk soon!`)}`}>Text reminder</a>}
          <button className="btn go" onClick={() => onResult('sold', c.id)}>Sold</button>
          <button className="btn" onClick={() => onResult('presented', c.id)}>Presented</button>
          <button className="btn" onClick={() => d.outcome(c.id, 'noshow')}>No-show</button>
          <button className="btn" onClick={() => onResult('reschedule', c.id)}>Move</button>
        </div>
      )}
      {rem && open && it.at > d.now && d.byId.has(c.id) && <ApptReminders c={c} rules={rem.rules} agentName={agentName} sent={rem.sent} live={rem.live} now={d.now}
        onOff={off => d.remindersOff(c.id, off)} onSetup={rem.onSetup} />}
      {/* a callback is a call like any first call (George, 2026-12-11): the dialer's results, not Sold / Presented */}
      {it.kind === 'callback' && tagKind(c.tag) === 'callback' && <CallbackKeys c={c} d={d} onBook={() => onResult('reschedule', c.id)} />}
      {/* after a sale: the underwriting questionnaires and the policy summary, right on the appointment (George, 2026-12-11) */}
      {onMail && d.byId.has(c.id) && (tagKind(c.tag) === 'sold' || d.sales.some(x => x.contactId === c.id)) && <div className="dacts">
        <button className="btn primary" onClick={() => onMail(c, 'forms')}>Fill questionnaires</button>
        <button className="btn" onClick={() => onMail(c, 'sale')}>Email policy summary</button></div>}
      {target && <ChangeResult at={it.at} target={target} c={c} d={d} onResult={onResult} />}
      {(it.kind === 'appt' || it.kind === 'callback') && it.at >= d.now - 3_600_000 && d.byId.has(c.id) && <Prep c={c} kind={it.kind === 'appt' ? 'appt' : 'callback'} agentName={agentName} now={d.now} />}
      <div className="dacts sub2">
        {d.byId.has(c.id) && <button className="linkish" onClick={() => onDial(c.id)}>Open in dialer</button>}
        {onMail && d.byId.has(c.id) && it.kind === 'appt' && <button className="linkish" onClick={() => onMail(c, 'health')}>Health questions</button>}
        {onMail && d.byId.has(c.id) && it.at <= d.now && !(tagKind(c.tag) === 'sold' || d.sales.some(x => x.contactId === c.id)) && <button className="linkish" onClick={() => onMail(c, 'forms')}>Fill questionnaires</button>}
        {(it.kind === 'appt' || it.kind === 'callback') && it.at >= d.now && <button className="linkish" onClick={ics}>Add to my calendar</button>}
        {onCancel && <ConfirmDelete label={it.kind === 'appt' ? 'Cancel appointment' : 'Remove callback'} onYes={onCancel} />}
      </div>
      {notes.length > 0 && <div className="hist"><div className="eyebrow">History</div>
        {notes.map((l, i) => <NoteRow key={l + i} line={l} onSave={saveNote} />)}</div>}
    </div>
  );
}

function CallbackKeys({ c, d, onBook }: { c: Contact; d: D; onBook: () => void }) {
  const [when, setWhen] = useState<string | null>(null);
  const keys: [DialerKey, string][] = [['noanswer', 'No answer'], ['voicemail', 'Voicemail'], ['notint', 'Not interested'], ['hungup', 'Hung up'], ['bad', 'Bad number'], ['dnc', 'Do not call']];
  return <>
    <div className="dacts">
      <button className="btn go" onClick={onBook}>Appointment</button>
      <button className="btn" onClick={() => setWhen(w => (w == null ? '' : null))}>Callback</button>
      {keys.map(([k, l]) => <button key={k} className="btn" onClick={() => d.press(c.id, k)}>{l}</button>)}
    </div>
    {when != null && <form className="dacts" onSubmit={e => { e.preventDefault(); if (when.trim()) { d.press(c.id, 'callback', { when }); setWhen(null); } }}>
      <input autoFocus value={when} onChange={e => setWhen(e.target.value)} placeholder="When? e.g. tomorrow 3pm" aria-label="Call back when" />
      <button className="btn primary" disabled={!when.trim()}>Set callback</button></form>}
  </>;
}

/** Prep for a booked appointment or callback (George, 2026-11-27): Claude's brief, the last call's AI notes and
 * what the calls taught us about the person. The same notes go on the calendar event (unless the client is invited). */
function Prep({ c, kind, agentName, now }: { c: Contact; kind: 'appt' | 'callback'; agentName: string; now: number }) {
  const last = lastCallNotes(c.notes), known = factsByTopic(c.profile, now);
  const ai = useAiBrief(c, kind, agentName, now, TZ);
  if (!ai.b && !ai.busy && !last && !known.length) return null;
  return <div className="brief b-known prep">
    <div className="bhead"><span className="eyebrow">Prep</span><small>{ai.b ? 'written by Claude' : ai.busy ? 'Claude is writing…' : ''}</small></div>
    {ai.b && <><p><b>Who.</b> {ai.b.who}</p><p><b>Where it stands.</b> {ai.b.stands}</p><p className="open"><b>Open with.</b> {ai.b.openWith}</p>
      {ai.b.watch.length > 0 && <ul>{ai.b.watch.map(w => <li key={w}>{w}</li>)}</ul>}</>}
    {last && <p className="blast"><b>Last call · {last.day}.</b> {last.text}</p>}
    {known.length > 0 && <div className="bknown"><span className="eyebrow">What we know</span>
      <dl>{known.map(g => <Fragment key={g.topic}><dt>{g.topic}</dt><dd>{g.items.map(f => f.fact).join(' · ')}</dd></Fragment>)}</dl></div>}
  </div>;
}

/** Change a result that was already saved: switch it to another result, or fix the details of the same one. */
export function ChangeResult({ at, target, c, d, onResult, onDone }: { at: number; target: AmendTarget; c: Contact; d: D; onResult: OnResult; onDone?: () => void }) {
  const name = `${c.first} ${c.last}`;
  const sale = target.from === 'sold' ? d.sales[target.index] : undefined;
  const noSale = target.from === 'presented' ? d.noSales[target.index] : undefined;
  const when = fmt({ month: 'numeric', day: 'numeric' }).format(at);
  const opts: { k: 'sold' | 'presented' | 'noshow' | 'reschedule'; label: string; cls: string }[] = [
    { k: 'sold', label: target.from === 'sold' ? 'Edit sale' : 'Sold', cls: 'go' },
    { k: 'presented', label: target.from === 'presented' ? 'Edit no-sale' : 'Presented, not sold', cls: '' },
    ...(target.from !== 'noshow' ? [{ k: 'noshow' as const, label: 'No-show', cls: '' }] : []),
    { k: 'reschedule', label: 'Book again', cls: '' },
  ];
  const go = (k: typeof opts[number]['k']) => {
    onDone?.();
    // the record itself goes along, so a list that moves while the form is open can't change someone else's result
    const held = holdTarget(d, target);
    if (k === 'noshow') return d.amend(held, 'noshow');
    const title = k === 'reschedule' ? `Book again: ${name}` : k === target.from ? `Edit ${when} ${k === 'sold' ? 'sale' : 'no-sale'}: ${name}`
      : `Change ${when} to ${k === 'sold' ? 'sold' : 'presented, not sold'}: ${name}`;
    const hasSpouse = !!sale && d.sales.some(x => x.spouse && x.contactId === sale.contactId && x.at === sale.at);
    onResult(k, c.id, { amend: held, initial: { title, sale: k === 'sold' && sale ? { ...asWritten(sale), ...(sale.declined ? { declined: sale.declined } : {}) } : undefined, noSale: k === 'presented' ? noSale : undefined, hasSpouse } });
  };
  return (
    <div className="change">
      <div className="eyebrow">Change this result</div>
      <div className="dacts">{opts.map(o => <button key={o.k} className={`btn ${o.cls}`} onClick={() => go(o.k)}>{o.label}</button>)}</div>
      <p className="hint">Fixes it everywhere: Sales, Results and the contact&rsquo;s history. Undo puts it back.</p>
    </div>
  );
}

/** Google Calendar on the Appointments page: connect, or what it's doing (George, 2026-11-26). */
function GcalStatus({ cal }: { cal: GoogleCal }) {
  if (cal.status === 'checking') return <span className="gcal">Google Calendar…</span>;
  if (cal.status === 'connected') return <span className="gcal on" title={`Booked appointments and callbacks are kept on ${cal.email ?? 'your'} Google Calendar. Moves in Google Calendar come back here, and your other Google events show here as busy time.`}>
    <i />Google Calendar on{cal.lastSync ? ` · synced ${new Date(cal.lastSync).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}
    <button className="linkish" onClick={() => void cal.sync()}>Sync now</button>
    {cal.meet.status === 'reconnect' && <button className="linkish" title="So Dispatch can read your Google Meet transcripts for presentation coaching" onClick={() => void connectGoogleCalendar()}>Allow Meet transcripts</button>}</span>;
  return <span className="gcal">
    {cal.status === 'reconnect' ? 'Google Calendar needs reconnecting' : cal.status === 'error' ? <span className="warnline" title={cal.error}>Calendar: {cal.error}</span> : 'Google Calendar is off'}
    <button className="btn primary sm" onClick={() => void connectGoogleCalendar()}>{cal.status === 'reconnect' ? 'Reconnect' : 'Connect Google Calendar'}</button></span>;
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hm = (m: number) => { const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const spoken = fmt({ weekday: 'short', hour: 'numeric', minute: '2-digit' });
const hoursLine = (h: WorkHours) => `${h.days.length === 7 ? 'Every day' : h.days.map(x => WD[x]).join(', ')} · ${hm(h.start)}–${hm(h.end)}`;

/** The next three open half hours inside working hours, with a line to read out or text. */
function OpeningsPop({ times, hours, onPick, onClose, onHours, onCopied }: { times: number[]; hours: WorkHours; onPick: (t: number) => void; onClose: () => void; onHours: () => void; onCopied: () => void }) {
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.openwrap')) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const words = times.map(t => spoken.format(t));
  const line = words.length ? `I have ${words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0]} (${TZ_NAME} time). Which works best?` : '';
  return <div className="openpop" role="dialog" aria-label="Next openings">
    {times.map(t => <div key={t} className="opt"><span>{whenFull.format(t)}</span><button className="btn sm" onClick={() => onPick(t)}>Book</button></div>)}
    {!times.length && <p className="hint">No open time in the next two weeks inside your working hours.</p>}
    {line && <><p className="say">{line}</p>
      <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(line).then(onCopied, () => {}); }}>Copy this line</button></>}
    <p className="hint">Working hours: {hoursLine(hours)}. <button className="linkish" onClick={onHours}>Change</button></p>
  </div>;
}

/** The agent's working hours: time outside them is greyed out on the calendar and skipped for openings. */
function HoursDialog({ hours, onSave, onClose }: { hours: WorkHours; onSave: (h: WorkHours) => void; onClose: () => void }) {
  const [start, setStart] = useState(hours.start), [end, setEnd] = useState(hours.end);
  const [days, setDays] = useState<number[]>(hours.days);
  const times = Array.from({ length: 37 }, (_, i) => 5 * 60 + i * 30);   // 5:00 AM to 11:00 PM
  const ok = end > start && days.length > 0;
  return <Dialog title="My working hours" onClose={onClose}>
    <div className="newev">
      <div className="nerow">
        <label><span>Start ({TZ_ABBR})</span><select value={start} onChange={e => setStart(+e.target.value)}>{times.map(m => <option key={m} value={m}>{hm(m)}</option>)}</select></label>
        <label><span>End ({TZ_ABBR})</span><select value={end} onChange={e => setEnd(+e.target.value)}>{times.map(m => <option key={m} value={m}>{hm(m)}</option>)}</select></label>
      </div>
      <div><span className="hint">Days I work</span>
        <div className="daypick">{[1, 2, 3, 4, 5, 6, 0].map(x => <button key={x} className={`chip ${days.includes(x) ? 'on' : ''}`}
          onClick={() => setDays(ds => ds.includes(x) ? ds.filter(y => y !== x) : [...ds, x].sort())}>{WD[x]}</button>)}</div></div>
      {end <= start && <p className="clash">End has to be after start.</p>}
      <p className="hint">Time outside these hours is greyed out. You can still book there if you need to.</p>
      <div className="bar"><span className="muted" />
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => { onSave({ start, end, days }); onClose(); }}>Save</button></div>
    </div>
  </Dialog>;
}
