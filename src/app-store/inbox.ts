// Changes the admin makes on another agent's Dispatch travel through that agent's inbox (George, 2026-11-27: "make it
// so that I can add leads and such to their dispatch while they're there"). The agent's own screen applies them, so
// neither side saves over the other. Pure, tested in test/inbox.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import { recordKey, sameRecord, type RecordList } from '../rules/records';
import { diffRecords, mergeNotes } from './changes';

/** Adds people and records only. A result that was changed or taken out travels as a ResultChange (changes.ts), in its own
 *  place, because a screen on older code reads this and ignores what it doesn't know (George, 2026-12-26). */
export interface Inbox<S = unknown, N = unknown> {
  contacts: Contact[];        // added
  removed: string[];
  changed?: Contact[];        // edited by the admin: replace the agent's copy (older screens; new ones send patches)
  /** Only the fields the admin changed (George, 2026-12-09): a whole-contact copy from an admin screen opened hours
   *  earlier undid the agent's newer results and appointments on that contact. */
  patches?: Patch[];
  events?: LogEvent[];        // history lines the admin's changes wrote
  sales?: S[]; noSales?: N[];
}

/** `notesWas` = the notes the sender started from, so lines the agent wrote since then are kept. */
type Patch = { id: string; set: Partial<Contact>; unset?: string[]; notesWas?: string };
type State<S, N> = { contacts: Contact[]; log: LogEvent[]; sales: S[]; noSales: N[] };

/** What changed between two copies of an agent's data, by contact id. `results` = people whose results changed: those go
 *  whole as a ResultChange, so nothing about them is sent here, except the contact itself when it is new. */
export function diffState<S, N>(a: State<S, N>, b: State<S, N>, results: ReadonlySet<string> = new Set()): Inbox<S, N> {
  const before = new Map(a.contacts.map(c => [c.id, c]));
  const now = new Set(b.contacts.map(c => c.id));
  const contacts: Contact[] = [], patches: Patch[] = [];
  for (const c of b.contacts) {
    const o = before.get(c.id);
    if (!o) contacts.push(c);
    else if (o !== c && !results.has(c.id) && JSON.stringify(o) !== JSON.stringify(c)) {
      const set: Record<string, unknown> = {}, unset: string[] = [];
      const oo = o as unknown as Record<string, unknown>, cc = c as unknown as Record<string, unknown>;
      for (const k of new Set([...Object.keys(oo), ...Object.keys(cc)])) {
        if (JSON.stringify(oo[k]) === JSON.stringify(cc[k])) continue;
        if (cc[k] === undefined) unset.push(k); else set[k] = cc[k];
      }
      patches.push({ id: c.id, set: set as Partial<Contact>, ...(unset.length ? { unset } : {}), ...('notes' in set ? { notesWas: o.notes ?? '' } : {}) });
    }
  }
  const removed = a.contacts.filter(c => !now.has(c.id)).map(c => c.id);
  const events = diffRecords('log', a.log, b.log).flatMap(r => (r.now && !r.was && !results.has((r.now as LogEvent).contactId) ? [r.now as LogEvent] : []));
  return { contacts, removed, patches, events };
}

export const isEmpty = (i: Inbox | null | undefined) => !i || !(i.contacts?.length || i.removed?.length || i.changed?.length || i.patches?.length || i.events?.length || i.sales?.length || i.noSales?.length);

/** Adds new changes to what is already waiting; a later edit of the same contact wins. */
export function mergeInbox<S, N>(box: Inbox<S, N> | null | undefined, add: Inbox<S, N>): Inbox<S, N> {
  const b = box ?? { contacts: [], removed: [] };
  const gone = new Set([...(b.removed ?? []), ...add.removed]);
  const byId = <T extends { id: string }>(xs: T[]) => [...new Map(xs.map(x => [x.id, x])).values()];
  return {
    contacts: byId([...(b.contacts ?? []), ...add.contacts].filter(c => !gone.has(c.id))),
    removed: [...gone],
    changed: byId([...(b.changed ?? []), ...(add.changed ?? [])].filter(c => !gone.has(c.id))),
    patches: mergePatches([...(b.patches ?? []), ...(add.patches ?? [])]).filter(x => !gone.has(x.id)),
    events: [...(b.events ?? []), ...(add.events ?? [])],
    sales: [...(b.sales ?? []), ...(add.sales ?? [])],
    noSales: [...(b.noSales ?? []), ...(add.noSales ?? [])],
  };
}

/** Several patches for one contact become one; later fields win. */
function mergePatches(xs: Patch[]): Patch[] {
  const m = new Map<string, Patch>();
  for (const x of xs) {
    const p = m.get(x.id);
    if (!p) { m.set(x.id, { ...x, set: { ...x.set }, ...(x.unset?.length ? { unset: [...x.unset] } : {}) }); continue; }
    const unset = new Set((p.unset ?? []).filter(k => !(k in x.set)));
    for (const k of x.unset ?? []) unset.add(k);
    const set = { ...p.set, ...x.set } as Record<string, unknown>;
    for (const k of x.unset ?? []) delete set[k];
    const notesWas = 'notes' in p.set ? p.notesWas : x.notesWas;
    m.set(x.id, { id: x.id, set: set as Partial<Contact>, ...(unset.size ? { unset: [...unset] } : {}), ...(notesWas != null ? { notesWas } : {}) });
  }
  return [...m.values()];
}

/** Applies waiting changes to the agent's data. New contacts join the end of today's order. */
export function applyInbox<T extends State<S, N> & { savedOrder: string[] }, S, N>(s: T, inbox: Inbox<S, N>, prep: (c: Contact) => Contact = c => c): T {
  if (isEmpty(inbox)) return s;
  const gone = new Set(inbox.removed ?? []);
  const have = new Set(s.contacts.map(c => c.id));
  const changed = new Map((inbox.changed ?? []).map(c => [c.id, prep(c)]));
  const patch = new Map((inbox.patches ?? []).map(x => [x.id, x]));
  const patched = (c: Contact): Contact => {
    const x = patch.get(c.id); if (!x) return c;
    const out = { ...c, ...x.set } as Record<string, unknown>;
    if (x.notesWas != null && x.set.notes != null) out.notes = mergeNotes(x.notesWas, x.set.notes, c.notes ?? '');
    for (const k of x.unset ?? []) delete out[k];
    return prep(out as unknown as Contact);
  };
  const stamp = Date.now();   // date assigned, when the sender didn't set it
  const add = (inbox.contacts ?? []).filter(c => !have.has(c.id) && !gone.has(c.id)).map(prep).map(c => (c.addedAt ? c : { ...c, addedAt: stamp }));
  const byAt = <T,>(xs: T[]) => xs.sort((x, y) => ((x as { at?: number }).at ?? 0) - ((y as { at?: number }).at ?? 0));
  // one record once: not when the agent has it, and not when the same one is waiting twice
  const plus = <T,>(list: RecordList, mine: T[], xs: T[] = []): T[] => {
    const known = new Set(mine.map(x => recordKey(list, x)));
    const fresh = xs.filter((x, i) => !known.has(recordKey(list, x)) && xs.findIndex(y => sameRecord(x, y)) === i);
    return fresh.length ? byAt([...mine, ...fresh]) : mine;
  };
  return { ...s,
    contacts: [...s.contacts.filter(c => !gone.has(c.id)).map(c => patched(changed.get(c.id) ?? c)), ...add],
    savedOrder: [...s.savedOrder.filter(id => !gone.has(id)), ...add.map(c => c.id)],
    log: plus('log', s.log, inbox.events),
    sales: plus('sales', s.sales, inbox.sales),
    noSales: plus('noSales', s.noSales, inbox.noSales) };
}

/** What is still waiting after `done` was applied: anything that arrived since is kept. */
export function minusInbox<S, N>(now: Inbox<S, N>, done: Inbox<S, N>): Inbox<S, N> {
  const left = <T,>(xs: T[] = [], ys: T[] = []) => { const rest = [...ys]; return xs.filter(x => { const i = rest.findIndex(y => sameRecord(x, y)); if (i < 0) return true; rest.splice(i, 1); return false; }); };
  return { contacts: left(now.contacts, done.contacts), removed: left(now.removed, done.removed), changed: left(now.changed, done.changed),
    patches: left(now.patches, done.patches), events: left(now.events, done.events), sales: left(now.sales, done.sales), noSales: left(now.noSales, done.noSales) };
}
