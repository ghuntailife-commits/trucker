'use client';
// The dialer's state on the agent's screen. Every click is applied here first with the same rules the server uses,
// so the screen changes instantly. In the demo the data lives in this browser only; with the database connected,
// each change is also sent to the server in the background.
import { addApptNote, changeNote as changeNoteLine } from '../calendar/apptNotes';
import { keepOptOut } from '../optout/optOut';
import { DNC_DAYS, liftDnc as lifted, markDnc, offEvent } from '../optout/mark';
import { withNewNumber } from '../contacts/badNumbers';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Contact, LogEvent } from '../rules/types';
import { DEFAULT_CONFIG, type Config } from '../rules/config';
import { dialerAction, disposition, quickNote, plainNote, quoDial, confirmAppt, toggleQual, type DialerKey, type DialerOpts } from '../rules/engine';
import { learnFreshScores } from '../rules/score';
import { realPresentations } from '../reports/presented';
import { realBookings } from '../reports/results';
import { buildToday, buildAppointments, joinOrder, type TodayRow, type ApptRow } from '../rules/today';
import { TAGS, tagKind, tagShort } from '../rules/tags';
import { mergeFacts, type Topic } from '../brief/profile';
import { sameDay, zoned } from '../rules/time';
import { addNote, dropNoteLine } from '../rules/engine';
import { moveBooking, type BookingChange } from '../calendar/reschedule';
import { saleNote, noSaleNote, saleDate, type SaleRecord, type NoSaleRecord, spouseNote, spouseRecord, type SpouseSale, withNoProd, withDeclined } from '../rules/results';
import { agentSeed, storageKey } from './agentSeeds';
import type { AgentId } from '../team/agents';
import { amendResult, declinedNote, findHeld, type AmendTarget, type AmendTo, type AmendForm } from '../rules/amend';
import { REAL_SEED } from './realSeed';
import { loadState, saveState, saveStateNow } from './store';
import { searchContacts } from '../search/conditions';
import { holdOpen, signedInAs } from '../live/kvStore';
import { applyInbox, diffState, isEmpty } from './inbox';
import { applyChanges, resultChanges, type Settled } from './changes';
import { nothing, onceStamp, readWaiting, sendLater, settle, type Waiting } from '../live/changeQueue';
import { withZone } from '../contacts/zones';
import { carryMoved } from '../library/carry';
import { hold as holdContact, resume as resumeContact, isHeld } from '../rules/hold';
import { whyLabel } from '../rules/schedule';
import { startOfDay } from '../rules/time';
import type { Recipe } from '../contacts/dialList';
import { isPos, posAfterPress } from '../pos/policy';
import { returnToLibrary } from './libraryReturns';
import { REST_REASON, REST_RULES, toRest } from '../library/resting';

export type Sale = SaleRecord;
export type NoSale = NoSaleRecord;

/** Older demo data stored a trial and a standard ALP and one objection: bring it up to the form's fields. */
function normalize(st: Saved): Saved {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sales = (st.sales ?? []).map((x: any) => x.alpType ? x : ({ at: x.at, contactId: x.contactId,
    alpType: x.standardAlp ? 'Standard' : 'Trial', alp: (x.standardAlp || x.trialAlp || 0), monthly: x.monthly ?? 0, wholeLife: 0, adb: 0,
    email: '', note: x.note ?? '', calledInto: !!x.calledInto }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const noSales = (st.noSales ?? []).map((x: any) => x.objections ? x : ({ at: x.at, contactId: x.contactId,
    objections: x.objection ? [x.objection] : [], reason: x.note ?? '', followUp: '', followUpNote: '', calledInto: !!x.calledInto }));
  // time zones filled in from city/state or area code where blank (George, 2026-11-26)
  return { ...st, sales, noSales, contacts: st.contacts.map(c => carryMoved(withZone(c))) };   // moved contacts start at 0 dials (2026-12-07)
}

/** What Undo puts back: earlier copies of changed or deleted contacts, and the IDs of contacts that were added. */
interface Snapshot { label: string; contact?: Contact; before?: Contact[]; added?: string[]; logLen: number; salesLen: number; noSalesLen: number;
  /** A changed result edits the middle of the lists, so Undo puts the whole lists back. */
  lists?: { log: LogEvent[]; sales: Sale[]; noSales: NoSale[] } }
const NO_LISTS: Recipe[] = [];
interface Saved {
  v: 1;
  contacts: Contact[];
  log: LogEvent[];
  sales: Sale[];
  noSales: NoSale[];
  snap: number;
  savedOrder: string[];
  savedAppts: string[];
  skips: string[];
  undo: Snapshot[];
  lastBackupTry: Record<string, number>;
  calls?: { at: number; contactId: string; seconds: number }[];
  pass?: number;
  /** Monthly ALP goal (the old goal cell on the Sales tab). */
  goal?: number;
  /** Contacts the agent added to Today by hand, for that day, in order (first = call next). */
  pins?: { id: string; day: number; at: number }[];
  /** A custom dialing list Today runs instead of the rules' list, for the day it was started (George, 2026-12-10). */
  dialList?: { name: string; ids: string[]; at: number; day: number; /** switched back to the regular Today for now (George, 2026-12-10) */ off?: boolean } | null;
  /** The agent's own Today settings, on top of the team rules. */
  prefs?: TodayPrefs;
  /** The agent's saved dialing lists, kept with their account so every device has them (George, 2026-12-17). */
  lists?: Recipe[];
  /** Changes from View as this data already took in or refused, and the inbox it last took in (George, 2026-12-26). */
  settled?: Settled[]; inboxAt?: string;
}
/** An agent's own Today settings (George, 2026-11-26): how many, the fresh/retry mix, lists left out. */
/** The agent's own Today settings (My Today). zonesOff: time zones left off; focus: companies first; freshOnly / retriesOnly. */
export interface TodayPrefs { /** Which contacts Today dials: truckers (every list but Hardcards) or Hardcards only, never mixed (George, 2026-12-01). */ deck?: 'truckers' | 'hardcards' | 'pos'; listSize?: number; freshShare?: number; offLists?: string[]; zonesOff?: string[]; focus?: string[]; minDials?: number; maxDials?: number }
export function withPrefs(CFG: Config, p?: TodayPrefs): Config {
  if (!p) return CFG;
  return { ...CFG, ...(p.listSize ? { listSize: p.listSize } : {}), ...(p.freshShare != null ? { freshShare: p.freshShare, freshShareByBlock: null } : {}),
    ...(p.focus?.length ? { focusCompanies: p.focus } : {}) };
}
/** Which Today deck a contact belongs to. */
export const deckOf = (c: Contact): 'truckers' | 'hardcards' | 'pos' => (c.list === 'Hardcards' ? 'hardcards' : isPos(c) ? 'pos' : 'truckers');
const feeds = (s: Saved) => {
  const p = s.prefs ?? {}, off = new Set(p.offLists ?? []), zoff = new Set(p.zonesOff ?? []);
  // callbacks, appointments and follow-ups (tagged) always stay; the zone and dial filters only shape untagged contacts
  // POS policyholders (George, 2026-12-21) are their own deck too, never mixed into truckers or hardcards
  return s.contacts.filter(c => deckOf(c) === (p.deck ?? 'truckers') && (p.deck && p.deck !== 'truckers' ? true : !off.has(c.list))
    && (c.tag ? true : !(zoff.has(c.zone || '?')) && (p.maxDials == null || c.dials <= p.maxDials) && (p.minDials == null || c.dials >= p.minDials)));
};

/** The reason chip for a dialing-list row, so its call brief still fits (callback, follow-up, no-show, fresh). */
const listWhy = (c: Contact, now: number, cfg: Config) => {
  const k = tagKind(c.tag);
  if (k === 'presented') return 'Follow-up';
  if (k === 'none' && !c.dials) return 'Fresh';
  return whyLabel(c, now, cfg) || 'Retry';
};
/** What every change to a contact goes through: an opt-out stays, a new one is dated, and a new number settles the bad ones. */
const settleMarks = (was: Contact | undefined, now: Contact, at: number, agent: string) =>
  withNewNumber(was, markDnc(was, keepOptOut(was, now, at), at, signedInAs() ?? agent));
/** What is waiting for this agent, laid on their newest data. The same inbox is never taken in twice. */
export const takeIn = (s: Saved, w: Waiting): Saved => {
  const stamp = onceStamp(w.stamp), again = !!stamp && s.inboxAt === stamp;
  let out = again || isEmpty(w.inbox) ? s : { ...applyInbox(s, w.inbox!, c => carryMoved(withZone(c))), ...(stamp ? { inboxAt: stamp } : {}) };
  out = applyChanges(out, w.changes);
  // Undo goes back by position, so an older Undo could take out the wrong record once other changes are in.
  return out.sales !== s.sales || out.noSales !== s.noSales || out.log !== s.log ? { ...out, undo: [] } : out;
};

export const took = (s: Saved, w: Waiting) => { const ids = new Set((s.settled ?? []).map(x => x.id)); return w.changes.every(c => ids.has(c.id)) && (isEmpty(w.inbox) || !onceStamp(w.stamp) || s.inboxAt === w.stamp); };
/** "agent|contact" with a changed result sent from this window: the rest about that person follows it, in order. */
const onItsWay = new Set<string>();

function fresh(now: number, agent: AgentId, tz: string): Saved {
  const r = agentSeed(agent, now, tz);
  return { v: 1, contacts: r.contacts, log: r.log, sales: r.sales, noSales: r.noSales, snap: 0, savedOrder: [], savedAppts: [],
    skips: [], undo: [], lastBackupTry: {}, goal: r.goal };
}

/** Contacts that bought (any sale on record) or were presented today: never on Today (George, 2026-12-03). */
function closedIds(s: Saved, now: number, tz: string): Set<string> {
  const out = new Set<string>();
  for (const x of s.sales ?? []) if (x.contactId) out.add(x.contactId);
  for (const x of s.noSales ?? []) if (x.contactId && sameDay(x.at, now, tz)) out.add(x.contactId);
  return out;
}

function resort(s: Saved, now: number, CFG0: Config): Saved {
  const CFG = withPrefs(CFG0, s.prefs);
  const sc = learnFreshScores(s.contacts, CFG.freshScoreMinResults);
  const base = { now, snap: now, savedOrder: [], savedAppts: [], dialTimes: dialTimes(s.log), freshScore: sc.ready ? sc.score : undefined, followUps: followUps(s.noSales, CFG.tz), closed: closedIds(s, now, CFG.tz) };
  const today = buildToday(feeds(s), base, CFG);
  const appts = buildAppointments(s.contacts, base, CFG);
  return { ...s, pass: sameDay(s.snap, now, CFG.tz) ? (s.pass ?? 1) + 1 : 1, snap: now, savedOrder: today.map(r => r.contact.id), savedAppts: appts.map(r => r.contact.id), skips: [] };
}

/** Follow-up day per contact, from its latest no-sale form that set one (start of that day, Eastern). */
function followUps(noSales: NoSale[], tz: string) {
  const m = new Map<string, number>(), at = new Map<string, number>();
  for (const n of noSales) {
    if ((at.get(n.contactId) ?? -1) > n.at) continue;
    at.set(n.contactId, n.at);
    if (!n.followUp) { m.delete(n.contactId); continue; }
    const [y, mo, d] = n.followUp.split('-').map(Number);
    m.set(n.contactId, zoned(y, mo, d, 0, 0, tz));
  }
  return m;
}

function dialTimes(log: LogEvent[]) {
  const m = new Map<string, number[]>();
  for (const e of log) if (e.kind === 'Dial') { const a = m.get(e.contactId); a ? a.push(e.at) : m.set(e.contactId, [e.at]); }
  return m;
}

export interface Stats { calls: number; avgTalk: number; left: number; total: number; done: number; dials: number; connects: number; scheduled: number; presented: number; sold: number }

/** One agent's dialer. `agent` picks whose contacts load (in the demo, George's real copy or made-up ones for the others);
 *  `CFG` is the rules in force, from Settings. */
export function useDialer(agent: AgentId = 'george', CFG: Config = DEFAULT_CONFIG) {
  /** taken in on this screen, not yet saved and off the queue */
  const toSettle = useRef<Waiting | null>(null), settling = useRef(false);
  const KEY = storageKey(agent);
  const [s, setS] = useState<Saved | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // load once (and re-sort on the first open of each day, like the sheet)
  useEffect(() => {
    let live = true;
    // what is waiting couldn't be read: open without it, and look again in a minute
    Promise.all([loadState<Saved>(KEY), readWaiting(agent).catch(() => null)]).then(([got, wait]) => {
      if (!live) return;
      const t = Date.now();
      let loaded = got && got.v === 1 ? got : fresh(t, agent, CFG.tz);
      loaded = normalize(loaded);
      // contacts the admin sent from the library while this screen was closed (useLibrary)
      if (wait && !nothing(wait)) {
        loaded = takeIn(loaded, wait);
        const me = signedInAs();
        if (!me || me === agent) toSettle.current = wait; else for (const c of wait.changes) onItsWay.add(`${agent}|${c.contactId}`);
      }
      if (!sameDay(loaded.snap, t, CFG.tz)) loaded = resort(loaded, t, CFG);
      setS(loaded);
    });
    const id = setInterval(() => setNow(Date.now()), 30_000);   // the list clock (was Order!H2)
    return () => { live = false; clearInterval(id); };
  }, []);
  // George (2026-11-27): contacts imported for an agent didn't show until they reloaded. Check the inbox every minute,
  // when the window comes back into view, and on Re-sort, so new contacts arrive while Dispatch is open.
  const pullInbox = useCallback(async () => {
    const me = signedInAs();
    if (me && me !== agent) return 0;
    if (toSettle.current) return 0;   // the last ones are still being saved
    const w = await readWaiting(agent).catch(() => null);
    if (!w || nothing(w) || toSettle.current) return 0;
    toSettle.current = w;
    setS(p => (p ? { ...takeIn(p, w) } : p));   // always a new copy, so it is saved and taken off the queue even when nothing changed
    const box = w.inbox ?? { contacts: [], removed: [] };
    // booked from the agent's booking link (George, 2026-12-01)
    const booked = [...(box.contacts ?? []), ...(box.changed ?? [])].filter(c => /Booked online for/.test(String(c.notes ?? "").split(' | ').at(-1) ?? ''));
    if (booked.length) say(booked.length === 1 ? `${booked[0].first} ${booked[0].last} booked an appointment from your booking link. It's on your calendar.`
      : `${booked.length} appointments were booked from your booking link. They're on your calendar.`);
    return box.contacts?.length ?? 0;
  }, [agent]);
  useEffect(() => {
    if (!s) return;
    const id = setInterval(() => { if (!document.hidden) void pullInbox(); }, 60_000);   // a hidden tab catches up when it comes back
    const vis = () => { if (document.visibilityState === 'visible') void pullInbox(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('focus', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', vis); };
  }, [!!s, pullInbox]); // eslint-disable-line react-hooks/exhaustive-deps
  // nothing is saved for someone who has no contacts and no history yet (live: their data arrives at switch-over)
  // The admin looking at someone else's Dispatch: changes go to that agent's inbox, and their own screen applies them
  // (George, 2026-11-27), so the admin and the agent never save over each other.
  const base = useRef<Saved | null>(null);
  const fwd = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!s) return;
    const me = signedInAs();
    if (me && me !== agent) {
      if (!base.current) { base.current = s; return; }
      if (fwd.current) return;
      holdOpen(1);
      fwd.current = setTimeout(() => {
        fwd.current = null; holdOpen(-1);
        const from = base.current!, to = latestS.current!;
        base.current = to;
        const mine = `${agent}|`, also = new Set([...onItsWay].filter(k => k.startsWith(mine)).map(k => k.slice(mine.length)));
        const results = resultChanges(from, to, also), inbox = diffState(from, to, new Set(results.map(x => x.contactId)));
        if (isEmpty(inbox) && !results.length) return;
        for (const x of results) onItsWay.add(mine + x.contactId);
        sendLater(agent, inbox, results, failed => {
          if (failed) say('Not sent yet. Dispatch keeps trying, so leave this page open.', 'warn');
          else if (results.length) say('Saved and waiting for their screen. It’s added the next time their Dispatch checks in.');
        });
      }, 1500);
      return;
    }
    const w = toSettle.current;
    if (w && !settling.current && took(s, w)) {
      settling.current = true;
      // saved first, then taken off the queue. If either fails the changes stay queued and are not applied twice.
      saveStateNow(KEY, s).then(() => settle(agent, w, s.settled)).then(() => {
        const no = (s.settled ?? []).filter(x => x.why && w.changes.some(c => c.id === x.id));
        if (no.length) say(`${no.length === 1 ? 'A change' : `${no.length} changes`} made to your results from another screen didn’t match yours, so yours stayed as is.`, 'warn');
      }).catch(() => { /* stays queued */ }).finally(() => { settling.current = false; toSettle.current = null; });
      return;
    }
    if (s.contacts.length || s.log.length || s.sales.length) saveState(KEY, s);
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const latestS = useRef<Saved | null>(null); latestS.current = s;

  const say = useCallback((text: string, kind: 'ok' | 'warn' = 'ok') => {
    setToast({ text, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);
  const clearToast = useCallback(() => { if (toastTimer.current) clearTimeout(toastTimer.current); setToast(null); }, []);

  const byId = useMemo(() => new Map((s?.contacts ?? []).map(c => [c.id, c])), [s?.contacts]);
  const scorer = useMemo(() => learnFreshScores(s?.contacts ?? [], CFG.freshScoreMinResults), [s?.contacts]);
  const ctx = useMemo(() => s && { now, snap: s.snap, savedOrder: s.savedOrder, savedAppts: s.savedAppts, dialTimes: dialTimes(s.log), followUps: followUps(s.noSales, CFG.tz), closed: closedIds(s, now, CFG.tz),
    freshScore: scorer.ready ? scorer.score : undefined }, [s, now, scorer]);
  // Today: the rules' list (without the ones skipped or replaced today, so the next contact fills in), with the
  // contacts the agent added by hand on top in their order (George, 2026-11-26)
  const today: TodayRow[] = useMemo(() => {
    if (!s || !ctx) return [];
    const skips = new Set(s.skips);
    const rows = buildToday(feeds(s).filter(c => !skips.has(c.id)), ctx, withPrefs(CFG, s.prefs));
    const day = startOfDay(now, CFG.tz);
    const dl = s.dialList;
    if (dl && dl.day === day && !dl.off) {
      const out: TodayRow[] = [];
      for (const id of dl.ids) {
        const c = byId.get(id); if (!c || isHeld(c, now) || skips.has(c.id)) continue;
        const done = c.lastDialed != null && c.lastDialed >= dl.at;
        out.push({ contact: c, why: done ? `DONE TODAY - ${tagShort(c.tag)}` : listWhy(c, now, CFG), done, nextAction: c.callAt, category: 1 });
      }
      return [...out.filter(r => !r.done), ...out.filter(r => r.done)];
    }
    const pins = (s.pins ?? []).filter(p => p.day === day);
    if (!pins.length) return rows;
    const pinned: TodayRow[] = [];
    for (const p of pins) {
      const c = byId.get(p.id); if (!c || isHeld(c, now) || skips.has(c.id)) continue;
      if (deckOf(c) !== (s.prefs?.deck ?? 'truckers')) continue;   // a pin stays on its own deck
      const done = c.lastDialed != null && c.lastDialed >= p.at;
      // the chip keeps the contact's own disposition (Callback, No-show, Retry...) so a hand-added row reads like the rest (Austin, 2026-12-23)
      if (!done) pinned.push({ contact: c, why: `${listWhy(c, now, CFG)} · added by you`, done: false, nextAction: c.callAt, category: 1 });
    }
    const ids = new Set(pinned.map(r => r.contact.id));
    return [...pinned, ...rows.filter(r => !ids.has(r.contact.id))];
  }, [s, ctx, byId, now]);
  const appts: ApptRow[] = useMemo(() => (s && ctx ? buildAppointments(s.contacts, ctx, CFG) : []), [s, ctx]);
  const queue = useMemo(() => today.filter(r => !r.done), [today]);
  const todayIds = useMemo(() => new Set(today.map(r => r.contact.id)), [today]);
  const onToday = useRef<Set<string>>(todayIds); onToday.current = todayIds;

  const stats: Stats = useMemo(() => {
    const ev = (s?.log ?? []).filter(e => sameDay(e.at, now, CFG.tz));
    const tags = ev.filter(e => e.kind === 'Tag');
    const real = realPresentations(s?.log ?? []);   // a follow-up call is not a new presentation (George, 2026-11-27)
    const presented = new Set(tags.filter(e => real.has(e)).map(e => e.contactId));
    const sold = (s?.sales ?? []).filter(x => !x.spouse && sameDay(x.at, now, CFG.tz)).length;
    const done = today.filter(r => r.done).length;
    const calls = (s?.calls ?? []).filter(x => sameDay(x.at, now, CFG.tz));
    const avgTalk = calls.length ? Math.round(calls.reduce((a, x) => a + x.seconds, 0) / calls.length) : 0;
    return { calls: calls.length, avgTalk, left: today.length - done, total: today.length, done,
      dials: ev.filter(e => e.kind === 'Dial').reduce((a, e) => a + e.count, 0),
      connects: tags.filter(e => e.reach).length,
      scheduled: (() => { const b = realBookings(s?.log ?? []); return tags.filter(e => b.has(e)).length; })(),
      presented: presented.size, sold };
  }, [s, now, today]);

  /** Apply a change to one contact, keeping an undo snapshot. */
  const commit = useCallback((id: string, label: string, fn: (c: Contact, t: number) => { contact: Contact; events: LogEvent[]; message: string; refused?: string; ignored?: boolean },
                              extra?: (st: Saved) => Partial<Saved>) => {
    setS(prev => {
      if (!prev) return prev;
      const c = prev.contacts.find(x => x.id === id);
      if (!c) { say('That contact is gone. The list was refreshed.', 'warn'); return prev; }
      const t = Date.now();
      const r0 = fn(c, t), r = { ...r0, contact: settleMarks(c, r0.contact, t, agent) };
      if (r.refused) { say(r.refused, 'warn'); return prev; }
      if (r.ignored) { if (r.message) say(r.message, 'warn'); return r.contact !== c ? { ...prev, contacts: prev.contacts.map(x => (x.id === id ? r.contact : x)) } : prev; }
      say(r.message);
      const snap: Snapshot = { label, contact: c, logLen: prev.log.length, salesLen: prev.sales.length, noSalesLen: prev.noSales.length };
      // George (2026-11-28, Gracie stuck at 197): a contact that filled in after the last re-sort joins the saved order
      // when it is dialed, so it stays on Today as done instead of vanishing and being replaced
      const order = joinOrder(prev.savedOrder, id, c.lastDialed, r.contact.lastDialed, onToday.current);
      const next: Saved = { ...prev, contacts: prev.contacts.map(x => (x.id === id ? r.contact : x)), log: [...prev.log, ...r.events],
        undo: [...prev.undo.slice(-19), snap], ...(order !== prev.savedOrder ? { savedOrder: order } : {}) };
      return { ...next, ...(extra ? extra(next) : {}) };
    });
    setNow(Date.now());
  }, [say]);

  const press = useCallback((id: string, key: DialerKey, opts: DialerOpts = {}) => {
    commit(id, key, (c, t) => {
      const r = dialerAction(c, key, t, CFG, { ...opts, lastBackupTryAt: s?.lastBackupTry[id] ?? null });
      if (key === 'dnc' && !r.refused) r.message += ` Calls and texts are blocked. A mistake? Fix it in Contacts > Do Not Call within ${DNC_DAYS} days.`;
      // POS households (George, 2026-12-21): the result is about the number just called; the next number moves up
      return isPos(c) && !r.refused ? { ...r, contact: posAfterPress(c, r.contact, key, t) } : r;
    }, opts.backupMode && (key === 'noanswer' || key === 'voicemail' || key === 'bad')
      ? st => ({ lastBackupTry: { ...st.lastBackupTry, [id]: Date.now() } }) : undefined);
  }, [commit, s?.lastBackupTry]);

  /** Takes a Do Not Call mark off once the server has (George, 2027-01-01). Older Undo steps could put the mark back, so they go. */
  const liftDnc = useCallback((id: string, o: { byName: string; reason: string }) => {
    const at = Date.now();
    setS(prev => { const c = prev?.contacts.find(x => x.id === id); return prev && c ? { ...prev, undo: [], log: [...prev.log, offEvent(c, at)], contacts: prev.contacts.map(x => (x === c ? lifted(c, { ...o, at, tz: CFG.tz }) : x)) } : prev; });
    setNow(Date.now());
  }, [CFG.tz]);

  const note = useCallback((id: string, text: string) => commit(id, 'note', (c, t) => quickNote(c, text, t, CFG)), [commit]);
  /** Notes typed on the calendar (George, 2026-12-29): saved word for word, edited or deleted one line at a time, each one Undo step. */
  const apptNote = useCallback((id: string, text: string) => commit(id, 'note', (c, t) => addApptNote(c, text, t, CFG.tz)), [commit]);
  const changeNote = useCallback((id: string, line: string, text: string | null) => commit(id, text == null ? 'delete note' : 'edit note', c => changeNoteLine(c, line, text)), [commit]);
  /** Facts from older calls, added quietly (no undo step, no message). */
  const learnFacts = useCallback((list: { id: string; facts: { topic: Topic; fact: string }[]; at: number }[]) => {
    if (!list.length) return;
    setS(prev => prev && { ...prev, contacts: prev.contacts.map(c => list.filter(l => l.id === c.id).reduce((x, l) => ({ ...x, profile: mergeFacts(x.profile, l.facts, l.at) }), c)) });
  }, []);
  /** A presentation matched to the wrong contact (George, 2026-12-03: Eva Jones's facts on Jestyn Williams): what it
   *  taught us moves to the right contact. Facts learned within 2 hours of the presentation's start come along. */
  const moveFacts = useCallback((fromId: string, toId: string, at: number, note?: string) => {
    if (fromId === toId) return;
    setS(prev => {
      if (!prev) return prev;
      const from = prev.contacts.find(c => c.id === fromId);
      const moving = (from?.profile ?? []).filter(f => f.at != null && f.at >= at - 10 * 60_000 && f.at <= at + 2 * 3_600_000);
      // the presentation's note line comes off the wrong contact too; the right one gets it when the moved presentation
      // is applied again (George, 2026-12-21: Tony Mathews's notes on Erik Morris)
      const notes = from && note ? dropNoteLine(from.notes, note) : from?.notes;
      if (!from || (!moving.length && notes === from.notes)) return prev;
      return { ...prev, contacts: prev.contacts.map(c => c.id === fromId ? { ...c, notes: notes ?? c.notes, profile: (c.profile ?? []).filter(f => !moving.includes(f)) }
        : c.id === toId ? { ...c, profile: mergeFacts(c.profile, moving.map(f => ({ topic: f.topic, fact: f.fact })), at) } : c) };
    });
  }, []);
  /** Takes one fact off a contact's "What we know" (it was about someone else, or wrong). */
  const dropFact = useCallback((id: string, topic: string, fact: string) => {
    setS(prev => prev && { ...prev, contacts: prev.contacts.map(c => c.id === id ? { ...c, profile: (c.profile ?? []).filter(f => !(f.topic === topic && f.fact === fact)) } : c) });
  }, []);
  /** A call's AI notes plus what it taught us about the person (the call brief's "What we know"). */
  const noteFacts = useCallback((id: string, text: string, facts: { topic: Topic; fact: string }[], at: number) => commit(id, 'note', (c, t) => {
    const r = plainNote(c, text, t, CFG);   // a client's text like "tomorrow 2pm" must not become a callback
    return facts.length ? { ...r, contact: { ...r.contact, profile: mergeFacts(r.contact.profile, facts, at) } } : r;
  }), [commit]);
  /** An outgoing Quo call counts as a dial (see quoDial). */
  const quoDialed = useCallback((id: string, at: number, via: 'Quo' | 'Dispatch' = 'Quo', secs = 0) => commit(id, `${via} call`, (c, t) => quoDial(c, at, t, via, secs)), [commit]);
  const confirm = useCallback((id: string) => commit(id, 'confirm', (c, t) => confirmAppt(c, t, CFG)), [commit]);
  /** Calendar engine (2026-12-21): move and/or resize a booked appointment or callback from the calendar. Reads the
   *  contact as it is now (not as the screen last drew it), so a newer change is never overwritten; one Undo step. */
  const rebook = useCallback((id: string, kind: 'appt' | 'callback', change: BookingChange, seen?: number | null) =>
    commit(id, change.at != null && change.mins == null ? (kind === 'appt' ? 'reschedule' : 'Move callback') : kind === 'appt' ? 'Resize appointment' : 'Resize callback',
      (c, t) => moveBooking(c, kind, change, t, CFG.tz, seen)), [commit]);
  const qual = useCallback((id: string, q: string) => commit(id, 'tag', c => toggleQual(c, q)), [commit]);
  /** Automatic reminders off (or back on) for this contact's current appointment (George, 2026-12-11). */
  const remindersOff = useCallback((id: string, off: boolean) => commit(id, 'reminders', c => ({ contact: { ...c, remOffAt: off ? c.callAt : null }, events: [],
    message: `${c.first} ${c.last}: automatic reminders ${off ? 'off for this appointment' : 'back on'}.` })), [commit]);

  /** Books an appointment or a callback at a set time, from the calendar's New event (George, 2026-11-26). */
  const book = useCallback((id: string, kind: 'appt' | 'callback', at: number, email?: string, note?: string) => {
    commit(id, kind, (c, t) => {
      const r = disposition(c, kind === 'appt' ? TAGS.scheduled : TAGS.callback, t, CFG, { when: at });
      const when = new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
      const x = note && !r.refused ? addApptNote(r.contact, note, t, CFG.tz).contact : r.contact;
      return { ...r, contact: email ? { ...x, email } : x, message: `${c.first} ${c.last}: ${kind === 'appt' ? 'appointment' : 'callback'} set for ${when}.` };
    });
  }, [commit]);

  type SaleIn = Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'>;
  type NoSaleIn = Omit<NoSaleRecord, 'at' | 'contactId' | 'calledInto'>;
  /** Closes out an appointment or a called-into presentation. Sold and Presented come with their checked form. */
  const outcome = useCallback((id: string, key: 'sold' | 'presented' | 'noshow' | 'reschedule',
                               form?: { sale?: SaleIn; noSale?: NoSaleIn; when?: number; spouse?: SpouseSale }) => {
    const tag = key === 'sold' ? TAGS.sold : key === 'presented' ? TAGS.presented : key === 'noshow' ? TAGS.noshow : TAGS.scheduled;
    const before = byId.get(id);
    const ci = before?.tag.startsWith('CALLED INTO') ?? false;
    const apptAt = before?.callAt ?? null;
    commit(id, key, (c, t) => {
      // moving a booked appointment (calendar drag, Move): not a new booking and not a dial, just a new time
      // (George, 2026-12-01: every move said "booked an appointment" and counted as another booking)
      if (key === 'reschedule' && tagKind(c.tag) === 'scheduled' && form?.when != null) {
        // the length the agent set, and reminders turned off for it, stay with the appointment; a time already past is
        // refused and nothing changes (calendar engine, 2026-12-21; Codex review: this path used to save it anyway)
        return moveBooking(c, 'appt', { at: form.when }, t, CFG.tz);
      }
      const r = disposition(c, tag, t, CFG, { when: form?.when ?? null });
      const line = key === 'sold' && form?.sale ? saleNote(form.sale, t, CFG.tz)
        : key === 'presented' && form?.noSale ? noSaleNote(form.noSale, t, CFG.tz) : '';
      let contact = line ? { ...r.contact, notes: addNote(r.contact.notes, line) } : r.contact;
      if (key === 'sold' && form?.sale && form.spouse) contact = { ...contact, notes: addNote(contact.notes, spouseNote(form.spouse, t, CFG.tz)) };
      // a spouse on the sale joins the household when none is kept yet (George, 2026-12-10)
      if (key === 'sold' && form?.spouse && !contact.spouse?.first) contact = { ...contact, spouse: { first: form.spouse.first, last: form.spouse.last || c.last, phone: '' } };
      if (form?.sale?.email) contact = { ...contact, email: form.sale.email };
      const who = `${c.first} ${c.last}`;
      const message = key === 'sold' && form?.sale ? `${who}: sale saved, ${form.sale.alpType} ALP $${form.sale.alp.toLocaleString('en-US')}${form.spouse ? `, spouse ${form.spouse.first} ${form.spouse.sale.alpType} ALP $${form.spouse.sale.alp.toLocaleString('en-US')}` : ''}.`
        : key === 'presented' ? `${who}: no-sale saved.` : key === 'noshow' ? `${who}: no-show saved.` : `${who}: appointment moved.`;
      return { ...r, contact, message };
    }, st => {
      const at = Date.now();
      const who = before ? { first: before.first, last: before.last, phone: before.phone || before.backup, company: before.company, list: before.list } : undefined;
      if (key === 'sold' && form?.sale) {
        const main: SaleRecord = { ...form.sale, at: saleDate(apptAt, at), contactId: id, calledInto: ci, who };
        return { sales: [...st.sales, main, ...(form.spouse ? [spouseRecord(main, form.spouse)] : [])] };
      }
      const again = before ? ['presented', 'sold'].includes(tagKind(before.tag)) : false;   // a follow-up call
      if (key === 'presented' && form?.noSale) return { noSales: [...st.noSales, { ...form.noSale, at, contactId: id, calledInto: ci, who, ...(again ? { again: true } : {}) }] };
      return {};
    });
  }, [commit, byId]);

  /** Change a result that was already saved (Appointments page): sold, presented, no-show, or booked again. */
  const amend = useCallback((target: AmendTarget, to: AmendTo, form: AmendForm = {}) => {
    setS(prev => {
      if (!prev) return prev;
      const r = amendResult(prev, target, to, form, Date.now(), CFG.tz);
      if ('error' in r) { say(r.error, 'warn'); return prev; }
      say(r.message);
      const changed = prev.contacts.find(c => !r.state.contacts.includes(c));
      const snap: Snapshot = { label: 'change result', before: changed ? [changed] : [], logLen: prev.log.length, salesLen: prev.sales.length,
        noSalesLen: prev.noSales.length, lists: { log: prev.log, sales: prev.sales, noSales: prev.noSales } };
      return { ...prev, ...r.state, undo: [...prev.undo.slice(-19), snap] };
    });
  }, [say]);

  /** A finished call (Call pressed until a result was picked), for talk-time stats. */
  const logCall = useCallback((id: string, seconds: number) => {
    setS(p => (p ? { ...p, calls: [...(p.calls ?? []), { at: Date.now(), contactId: id, seconds }] } : p));
  }, []);

  const skip = useCallback((id: string) => { setS(p => (p ? { ...p, skips: [...p.skips, id] } : p)); say('Skipped for today.'); }, [say]);
  /** Off Today for today, and the next contact in line takes the spot. */
  const replace = useCallback((id: string) => {
    const c = byId.get(id);
    setS(p => (p ? { ...p, skips: [...p.skips, id], pins: (p.pins ?? []).filter(x => x.id !== id) } : p));
    say(`${c ? `${c.first} ${c.last}` : 'Contact'} is off Today for today. The next contact took the spot.`);
  }, [say, byId]);
  /** Puts a contact on Today by hand: at the very top ("Call next") or after the others added by hand. */
  const pin = useCallback((id: string, first = false) => {
    const c = byId.get(id); if (!c) return;
    const t = Date.now(), day = startOfDay(t, CFG.tz);
    if (isHeld(c, t)) commit(id, 'Resume', (x, tt) => ({ contact: resumeContact(x, tt, CFG.tz), events: [], message: '' }));
    setS(p => {
      if (!p) return p;
      const rest = (p.pins ?? []).filter(x => x.day === day && x.id !== id);
      const mine = { id, day, at: t };
      return { ...p, skips: p.skips.filter(x => x !== id), pins: first ? [mine, ...rest] : [...rest, mine] };
    });
    say(first ? `${c.first} ${c.last} is next up.` : `${c.first} ${c.last} added to Today.`);
  }, [byId, commit, say]);
  /** Today dials this list (in this order) until the agent ends it or the day ends. */
  const startList = useCallback((name: string, ids: string[]) => {
    const t = Date.now();
    setS(p => (p ? { ...p, dialList: { name, ids, at: t, day: startOfDay(t, CFG.tz) } } : p));
    say(`Dialing list started: ${ids.length} contacts.`);
  }, [say]);
  /** Switch Today between the regular list and the custom one, keeping both. */
  const switchList = useCallback((on: boolean) => { setS(p => (p?.dialList ? { ...p, dialList: { ...p.dialList, off: !on } } : p)); }, []);
  const endList = useCallback(() => { setS(p => (p ? { ...p, dialList: null } : p)); say('Back to your Today list.'); }, [say]);
  /** Save (or replace, by name) one of the agent's dialing lists; delete one by name. */
  const saveList = useCallback((r: Recipe) => { setS(p => (p ? { ...p, lists: [...(p.lists ?? []).filter(x => x.name !== r.name), { ...r, builtIn: undefined }] } : p)); }, []);
  const deleteList = useCallback((name: string) => { setS(p => (p ? { ...p, lists: (p.lists ?? []).filter(x => x.name !== name) } : p)); }, []);
  const unpin = useCallback((id: string) => { setS(p => (p ? { ...p, pins: (p.pins ?? []).filter(x => x.id !== id) } : p)); }, []);
  /** Pause (until resumed) or rest for 75 days: off Today and out of the automatic list. */
  const hold = useCallback((id: string, kind: 'pause' | 'rest') => {
    commit(id, kind === 'pause' ? 'Pause' : 'Rest', (c, t) => ({ contact: holdContact(c, kind, t, CFG.tz), events: [],
      message: kind === 'pause' ? `${c.first} ${c.last} paused. Resume any time from Contacts.` : `${c.first} ${c.last} resting for 75 days. In about 10 minutes they go back to the contact library to rest (Undo before then keeps them).` }));
    setS(p => (p ? { ...p, pins: (p.pins ?? []).filter(x => x.id !== id) } : p));
  }, [commit]);
  /** Pause or rest many at once: ticked or dragged onto "Paused · resting" on Contacts (George, 2026-12-05). One Undo. */
  const holdMany = useCallback((ids: string[], kind: 'pause' | 'rest') => {
    const want = new Set(ids);
    setS(prev => {
      if (!prev) return prev;
      const t = Date.now();
      const before = prev.contacts.filter(c => want.has(c.id));
      if (!before.length) return prev;
      const changed = new Map(before.map(c => [c.id, holdContact(c, kind, t, CFG.tz)]));
      const snap: Snapshot = { label: `${kind === 'pause' ? 'pause' : 'rest'} ${before.length}`, before, logLen: prev.log.length, salesLen: prev.sales.length, noSalesLen: prev.noSales.length };
      return { ...prev, contacts: prev.contacts.map(c => changed.get(c.id) ?? c), pins: (prev.pins ?? []).filter(x => !want.has(x.id)), undo: [...prev.undo.slice(-19), snap] };
    });
    const k = ids.length;
    say(kind === 'pause' ? `${k} contact${k === 1 ? '' : 's'} paused. Resume any time from Contacts.`
      : `${k} contact${k === 1 ? '' : 's'} resting for 75 days. In about 10 minutes they go back to the contact library to rest (Undo before then keeps them).`);
    setNow(Date.now());
  }, [say]);
  const resume = useCallback((id: string) => {
    commit(id, 'Resume', (c, t) => ({ contact: resumeContact(c, t, CFG.tz), events: [], message: `${c.first} ${c.last} is back on the calling list.` }));
  }, [commit]);
  const setPrefs = useCallback((p: TodayPrefs) => { setS(x => (x ? { ...x, prefs: p } : x)); }, []);

  const undo = useCallback(() => {
    setS(prev => {
      if (!prev || !prev.undo.length) { say('Nothing to undo.', 'warn'); return prev; }
      const u = prev.undo[prev.undo.length - 1];
      const before = u.before ?? (u.contact ? [u.contact] : []);
      const back = new Map(before.map(c => [c.id, c])), added = new Set(u.added ?? []);
      let contacts = prev.contacts.filter(x => !added.has(x.id)).map(x => back.get(x.id) ?? x);
      const missing = before.filter(c => !contacts.some(x => x.id === c.id));
      contacts = [...contacts, ...missing];
      say(before.length === 1 && !added.size ? `Undid ${before[0].first} ${before[0].last} (${u.label}).` : `Undid ${u.label}.`);
      if (u.lists) return { ...prev, contacts, ...u.lists, undo: prev.undo.slice(0, -1) };
      return { ...prev, contacts, log: prev.log.slice(0, u.logLen),
        sales: prev.sales.slice(0, u.salesLen), noSales: prev.noSales.slice(0, u.noSalesLen), undo: prev.undo.slice(0, -1) };
    });
  }, [say]);

  /** Change, add or delete several contacts as one step (Needs Number save, import, edits). One Undo puts it all back. */
  const batch = useCallback((label: string, change: { changed?: Contact[]; added?: Contact[]; removed?: string[]; events?: LogEvent[] }, message: string) => {
    setS(prev => {
      if (!prev) return prev;
      const was = new Map(prev.contacts.map(c => [c.id, c]));
      const changed = new Map((change.changed ?? []).map(c => [c.id, settleMarks(was.get(c.id), c, Date.now(), agent)]));
      const removed = new Set(change.removed ?? []);
      const before = prev.contacts.filter(c => changed.has(c.id) || removed.has(c.id));
      const snap: Snapshot = { label, before, added: (change.added ?? []).map(c => c.id), logLen: prev.log.length,
        salesLen: prev.sales.length, noSalesLen: prev.noSales.length };
      const stamp = Date.now();   // "date assigned" for contacts arriving now
      const contacts = [...prev.contacts.filter(c => !removed.has(c.id)).map(c => changed.get(c.id) ?? c), ...(change.added ?? []).map(c => (c.addedAt ? c : { ...c, addedAt: stamp }))];
      // contacts added today join the end of today's saved order, like the sheet's import
      const savedOrder = change.added?.length ? [...prev.savedOrder, ...change.added.map(c => c.id)] : prev.savedOrder;
      return { ...prev, contacts, savedOrder, log: [...prev.log, ...(change.events ?? [])], undo: [...prev.undo.slice(-19), snap] };
    });
    say(message);
    setNow(Date.now());
  }, [say]);

  /** No prod a sale, or count it again (George, 2026-12-16). The sale is found by its time and contact. One Undo step. */
  const setNoProd = useCallback((sale: Sale, on: boolean) => {
    setS(prev => {
      if (!prev) return prev;
      const at = findHeld(prev, 'sold', { rec: sale });
      if ('error' in at) { say(at.error, 'warn'); return prev; }
      const sales = prev.sales.slice(); sales[at.index] = withNoProd(sales[at.index], on, Date.now());
      say(on ? 'Marked No prod: the sale stays, its ALP no longer counts.' : 'Counted again: its ALP is back in your totals.');
      return { ...prev, sales, undo: [...prev.undo.slice(-19), { label: on ? 'no prod' : 'count again', logLen: prev.log.length, salesLen: prev.sales.length, noSalesLen: prev.noSales.length,
        lists: { log: prev.log, sales: prev.sales, noSales: prev.noSales } }] };
    });
    setNow(Date.now());
  }, [say]);

  /** Declined in underwriting, or not after all (George, 2026-12-26). Like No prod, with a dated note on the contact. */
  const setDeclined = useCallback((sale: Sale, on: boolean) => {
    setS(prev => {
      if (!prev) return prev;
      const at = findHeld(prev, 'sold', { rec: sale });
      if ('error' in at) { say(at.error, 'warn'); return prev; }
      const t = Date.now(), next = withDeclined(prev.sales[at.index], on, t), sales = prev.sales.slice(), c = prev.contacts.find(x => x.id === sale.contactId);
      sales[at.index] = next;
      const contacts = c ? prev.contacts.map(x => (x.id === c.id ? { ...x, notes: addNote(x.notes, declinedNote(next, t, CFG.tz)) } : x)) : prev.contacts;
      say(on ? 'Marked declined: it stays in your sales, and its ALP no longer counts.' : 'Not declined: its ALP counts again.');
      return { ...prev, contacts, sales, undo: [...prev.undo.slice(-19), { label: on ? 'declined' : 'not declined', before: c ? [c] : [], logLen: prev.log.length, salesLen: prev.sales.length, noSalesLen: prev.noSales.length,
        lists: { log: prev.log, sales: prev.sales, noSales: prev.noSales } }] };
    });
    setNow(Date.now());
  }, [say, CFG.tz]);

  /** A sale from a company lead, referral or other source: no contact behind it, one Undo step. */
  const addOutsideSale = useCallback((rec: Sale) => {
    setS(prev => prev ? { ...prev, sales: [...prev.sales, rec].sort((a, b) => a.at - b.at),
      undo: [...prev.undo.slice(-19), { label: 'add sale', logLen: prev.log.length, salesLen: prev.sales.length, noSalesLen: prev.noSales.length,
        lists: { log: prev.log, sales: prev.sales, noSales: prev.noSales } }] } : prev);
    say(`Sale added: ${rec.who?.first ?? ''} ${rec.who?.last ?? ''}, ${rec.alpType} $${Math.round(rec.alp).toLocaleString('en-US')}.`);
    setNow(Date.now());
  }, [say]);

  const setGoal = useCallback((g: number) => {
    setS(p => (p ? { ...p, goal: g } : p));
    say(`Monthly goal set to $${g.toLocaleString('en-US')}.`);
  }, [say]);

  const reSort = useCallback(() => {
    void pullInbox().then(n => {
      setS(p => (p ? resort(p, Date.now(), CFG) : p)); setNow(Date.now());
      say(n ? `Today re-sorted with ${n} new contact${n === 1 ? '' : 's'}.` : 'Today re-sorted: a fresh pass.');
    });
  }, [say, pullInbox]);
  /** Switches Today between Truckers and Hardcards and builds that list fresh (George, 2026-12-01). */
  const setDeck = useCallback((deck: 'truckers' | 'hardcards' | 'pos') => {
    setS(p => (p ? resort({ ...p, prefs: { ...(p.prefs ?? {}), deck } }, Date.now(), CFG) : p)); setNow(Date.now());
    say(deck === 'hardcards' ? 'Today is now your Hardcards list. Truckers are off until you switch back.' : deck === 'pos' ? 'Today is now your POS policyholders. Truckers are off until you switch back.' : 'Today is now your Truckers list. Hardcards and POS are off until you switch back.');
  }, [say]);
  /** Takes contacts off this agent's list and sends them back to the contact library with notes and history. */
  const removeToLibrary = useCallback(async (ids: string[], reason: string, agentName: string) => {
    const cs = ids.map(id => byId.get(id)).filter((c): c is Contact => !!c);
    if (!cs.length) return;
    const t = Date.now();
    const noted = cs.map(c => ({ ...c, notes: addNote(c.notes, `${new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, month: 'numeric', day: 'numeric' }).format(t)}: Returned to the library by ${agentName}${reason ? ` (${reason})` : ''}`) }));
    // George 2026-12-20: hand-returned contacts go to the library's Aged tab too (still pickable and sendable there)
    await returnToLibrary(agent, agentName, noted, reason, t, () => t + REST_RULES.days * 86_400_000);
    batch('Back to library', { removed: cs.map(c => c.id) }, cs.length === 1 ? `${cs[0].first} ${cs[0].last} went back to the contact library with their notes.` : `${cs.length} contacts went back to the contact library with their notes.`);
  }, [byId, agent, batch]);
  /** Resting contacts go back to the library's Resting tab (George, 2026-12-04; src/library/resting.ts). Own screen only. */
  const sweeping = useRef(false);
  const restSweep = useCallback(async (agentName: string) => {
    const me = signedInAs();
    if ((me && me !== agent) || sweeping.current || !s) return 0;
    const t = Date.now();
    const out = toRest(s.contacts, t);
    if (!out.length) return 0;
    sweeping.current = true;
    try {
      const day = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, month: 'numeric', day: 'numeric' }).format(ms);
      for (const why of ['rested', 'worn', 'idle', 'noshow', 'notint', 'dnc'] as const) {
        const grp = out.filter(o => o.why === why);
        if (!grp.length) continue;
        const until = new Map(grp.map(o => [o.c.id, o.until]));
        const noted = grp.map(o => ({ ...o.c, notes: addNote(o.c.notes, why === 'dnc' ? `${day(t)}: Back to the contact library for a DNC check (marked Do not call)`
          : `${day(t)}: Back to the contact library to rest until ${day(o.until)} (${REST_REASON[why].toLowerCase()})`) }));
        await returnToLibrary(agent, agentName, noted, REST_REASON[why], t, c => until.get(c.id));
      }
      batch('Resting to library', { removed: out.map(o => o.c.id) }, out.length === 1 ? `${out[0].c.first} ${out[0].c.last} went back to the contact library to rest.`
        : `${out.length} resting contacts went back to the contact library.`);
      return out.length;
    } finally { sweeping.current = false; }
  }, [s, agent, batch, CFG.tz]);
  const say2 = say;
  const resetDemo = useCallback(() => { const t = Date.now(); setS(resort(fresh(t, agent, CFG.tz), t, CFG)); say('Demo data reset.'); }, [say]);

  const recent = useMemo(() => {
    const seen = new Set<string>(), out: { contact: Contact; at: number; tag: string }[] = [];
    for (let i = (s?.log.length ?? 0) - 1; i >= 0 && out.length < 12; i--) {
      const e = s!.log[i];
      if (seen.has(e.contactId)) continue;
      const c = byId.get(e.contactId);
      if (c) { seen.add(e.contactId); out.push({ contact: c, at: e.at, tag: c.tag }); }
    }
    return out;
  }, [s, byId]);

  // Smart search (George, 2026-12-12): any words in any field, last 4 digits of a phone, best matches first
  const find = useCallback((q: string) => searchContacts(s?.contacts ?? [], q, Date.now(), 25).hits, [s?.contacts]);

  const dialList = s?.dialList && s.dialList.day === startOfDay(now, CFG.tz) ? s.dialList : null;
  const listLeft = dialList ? dialList.ids.filter(id => { const c = byId.get(id); return c && !isHeld(c, now) && !(c.lastDialed != null && c.lastDialed >= dialList.at); }).length : 0;
  return { ready: !!s, now, today, dialList, startList, endList, switchList, listLeft, lists: s?.lists ?? NO_LISTS, saveList, deleteList, appts, queue, stats, toast, clearToast, byId, recent, noteFacts, learnFacts, moveFacts, dropFact, log: s?.log ?? [], canUndo: !!s?.undo.length, batch, book, addOutsideSale, setNoProd, setDeclined, confirm, qual, remindersOff, scorer, cfg: CFG, say: say2, contacts: s?.contacts ?? [], pass: s?.pass ?? 1, noSales: s?.noSales ?? [],
    undoLabel: s?.undo.at(-1)?.label, liftDnc, rebook, press, note, apptNote, changeNote, quoDialed, outcome, amend, skip, replace, pin, unpin, hold, holdMany, resume, prefs: s?.prefs ?? {}, setPrefs, setDeck, deck: s?.prefs?.deck ?? 'truckers', removeToLibrary, restSweep, pins: s?.pins ?? [], logCall, undo, reSort, resetDemo, find, sales: s?.sales ?? [], goal: s?.goal ?? 25000, agent, setGoal, calls: s?.calls ?? [] };
}
