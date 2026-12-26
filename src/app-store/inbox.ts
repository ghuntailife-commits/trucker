// Changes the admin makes on another agent's Dispatch travel through that agent's inbox (George, 2026-11-27: "make it
// so that I can add leads and such to their dispatch while they're there"). The agent's own screen applies them, so
// neither side saves over the other. Pure, tested in test/inbox.test.ts.
import type { Contact, LogEvent } from '../rules/types';

export interface Inbox<S = unknown, N = unknown> {
  contacts: Contact[];        // added
  removed: string[];
  changed?: Contact[];        // edited by the admin: replace the agent's copy (older screens; new ones send patches)
  /** Only the fields the admin changed (George, 2026-12-09): a whole-contact copy from an admin screen opened hours
   *  earlier undid the agent's newer results and appointments on that contact. */
  patches?: { id: string; set: Partial<Contact>; unset?: string[] }[];
  events?: LogEvent[];        // history lines the admin's changes wrote
  sales?: S[]; noSales?: N[];
  /** Records that changed or were taken out (George, 2026-12-26: editing Austin's sales with View as looked saved and
   *  never reached him). In the order they were made, applied after everything above. */
  edits?: RecordEdit[];
}
type RecordList = 'log' | 'sales' | 'noSales';
/** One record: `set` and `unset` change only those fields, `add` puts it (back) in, `remove` takes it out. */
export type RecordEdit = { list: RecordList; key: string } & ({ set: Record<string, unknown>; unset?: string[] } | { add: object } | { remove: true });

type State<S, N> = { contacts: Contact[]; log: LogEvent[]; sales: S[]; noSales: N[] };

/** What changed between two copies of an agent's data (by contact id; history, sales and no-sales by what was
 *  added, changed or taken out). */
export function diffState<S, N>(a: State<S, N>, b: State<S, N>): Inbox<S, N> {
  const before = new Map(a.contacts.map(c => [c.id, c]));
  const now = new Set(b.contacts.map(c => c.id));
  const contacts: Contact[] = [], patches: NonNullable<Inbox['patches']> = [];
  for (const c of b.contacts) {
    const o = before.get(c.id);
    if (!o) contacts.push(c);
    else if (o !== c && JSON.stringify(o) !== JSON.stringify(c)) {
      const set: Record<string, unknown> = {}, unset: string[] = [];
      const oo = o as unknown as Record<string, unknown>, cc = c as unknown as Record<string, unknown>;
      for (const k of new Set([...Object.keys(oo), ...Object.keys(cc)])) {
        if (JSON.stringify(oo[k]) === JSON.stringify(cc[k])) continue;
        if (cc[k] === undefined) unset.push(k); else set[k] = cc[k];
      }
      patches.push({ id: c.id, set: set as Partial<Contact>, ...(unset.length ? { unset } : {}) });
    }
  }
  const removed = a.contacts.filter(c => !now.has(c.id)).map(c => c.id);
  const log = diffRecords('log', a.log, b.log), sales = diffRecords('sales', a.sales, b.sales), noSales = diffRecords('noSales', a.noSales, b.noSales);
  const edits = [...sales.edits, ...noSales.edits, ...log.edits];
  return { contacts, removed, patches, events: log.added, sales: sales.added, noSales: noSales.added, ...(edits.length ? { edits } : {}) };
}

/** What makes a record the same one after an edit: when it happened and whose it is. A spouse's policy is its own sale. */
function recordKey(list: RecordList, x: unknown): string {
  const r = x as { at?: number; contactId?: string; kind?: string; spouse?: boolean };
  return [r?.at, r?.contactId, list === 'log' ? r?.kind : list === 'sales' && r?.spouse ? 'spouse' : ''].join('|');
}
const fields = (x: unknown) => x as Record<string, unknown>;
/** Which fields of a record changed, or null when none did. */
function changes(o: unknown, n: unknown): { set: Record<string, unknown>; unset?: string[] } | null {
  const set: Record<string, unknown> = {}, unset: string[] = [];
  for (const k of new Set([...Object.keys(fields(o)), ...Object.keys(fields(n))])) {
    if (JSON.stringify(fields(o)[k]) === JSON.stringify(fields(n)[k])) continue;
    if (fields(n)[k] === undefined) unset.push(k); else set[k] = fields(n)[k];
  }
  return Object.keys(set).length || unset.length ? { set, ...(unset.length ? { unset } : {}) } : null;
}
function diffRecords<T>(list: RecordList, a: T[], b: T[]): { added: T[]; edits: RecordEdit[] } {
  // untouched records are the same objects in both copies, so a long history costs nothing to compare
  const inA = new Set(a), inB = new Set(b), out = new Map<string, T[]>(), added: T[] = [], edits: RecordEdit[] = [];
  for (const x of a) if (!inB.has(x)) { const k = recordKey(list, x); out.set(k, [...(out.get(k) ?? []), x]); }
  for (const y of b) if (!inA.has(y)) {
    const key = recordKey(list, y), old = out.get(key)?.shift();
    if (old === undefined) { added.push(y); continue; }
    const c = changes(old, y);
    if (c) edits.push({ list, key, ...c });
  }
  for (const [key, left] of out) for (let i = 0; i < left.length; i++) edits.push({ list, key, remove: true });
  return { added, edits };
}

export const isEmpty = (i: Inbox | null | undefined) => !i || !(i.contacts?.length || i.removed?.length || i.changed?.length || i.patches?.length || i.events?.length || i.sales?.length || i.noSales?.length || i.edits?.length);

/** Adds new changes to what is already waiting; a later edit of the same contact wins. */
export function mergeInbox<S, N>(box: Inbox<S, N> | null | undefined, add: Inbox<S, N>): Inbox<S, N> {
  const b = box ?? { contacts: [], removed: [] };
  const gone = new Set([...(b.removed ?? []), ...add.removed]);
  // A record put back after a waiting edit or removal has to go after it.
  const touched = new Set((b.edits ?? []).map(e => `${e.list}|${e.key}`)), late: RecordEdit[] = [];
  const early = <T,>(list: RecordList, xs: T[] = []): T[] => xs.filter(x => { const key = recordKey(list, x); if (!touched.has(`${list}|${key}`)) return true; late.push({ list, key, add: x as object }); return false; });
  const events = early('log', add.events), sales = early('sales', add.sales), noSales = early('noSales', add.noSales), edits = [...(b.edits ?? []), ...late, ...(add.edits ?? [])];
  const byId = <T extends { id: string }>(xs: T[]) => [...new Map(xs.map(x => [x.id, x])).values()];
  return {
    contacts: byId([...(b.contacts ?? []), ...add.contacts].filter(c => !gone.has(c.id))),
    removed: [...gone],
    changed: byId([...(b.changed ?? []), ...(add.changed ?? [])].filter(c => !gone.has(c.id))),
    patches: mergePatches([...(b.patches ?? []), ...(add.patches ?? [])]).filter(x => !gone.has(x.id)),
    events: [...(b.events ?? []), ...events],
    sales: [...(b.sales ?? []), ...sales],
    noSales: [...(b.noSales ?? []), ...noSales],
    ...(edits.length ? { edits } : {}),
  };
}

/** Several patches for one contact become one; later fields win. */
function mergePatches(xs: NonNullable<Inbox['patches']>): NonNullable<Inbox['patches']> {
  const m = new Map<string, { id: string; set: Partial<Contact>; unset?: string[] }>();
  for (const x of xs) {
    const p = m.get(x.id);
    if (!p) { m.set(x.id, { id: x.id, set: { ...x.set }, ...(x.unset?.length ? { unset: [...x.unset] } : {}) }); continue; }
    const unset = new Set((p.unset ?? []).filter(k => !(k in x.set)));
    for (const k of x.unset ?? []) unset.add(k);
    const set = { ...p.set, ...x.set } as Record<string, unknown>;
    for (const k of x.unset ?? []) delete set[k];
    m.set(x.id, { id: x.id, set: set as Partial<Contact>, ...(unset.size ? { unset: [...unset] } : {}) });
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
    for (const k of x.unset ?? []) delete out[k];
    return prep(out as unknown as Contact);
  };
  const stamp = Date.now();   // date assigned, when the sender didn't set it
  const add = (inbox.contacts ?? []).filter(c => !have.has(c.id) && !gone.has(c.id)).map(prep).map(c => (c.addedAt ? c : { ...c, addedAt: stamp }));
  const seen = new Set(s.log.map(e => `${e.at}|${e.contactId}|${e.kind}`));
  const events = (inbox.events ?? []).filter(e => !seen.has(`${e.at}|${e.contactId}|${e.kind}`));
  const newOnes = <T,>(list: RecordList, have: T[], xs: T[] = []) => { const seen = new Set(have.map(x => recordKey(list, x))); return xs.filter(x => !seen.has(recordKey(list, x))); };
  const sales = newOnes('sales', s.sales, inbox.sales), noSales = newOnes('noSales', s.noSales, inbox.noSales);
  const edited = <T,>(list: RecordList, xs: T[]) => applyEdits(list, xs, inbox.edits);
  return { ...s,
    contacts: [...s.contacts.filter(c => !gone.has(c.id)).map(c => patched(changed.get(c.id) ?? c)), ...add],
    savedOrder: [...s.savedOrder.filter(id => !gone.has(id)), ...add.map(c => c.id)],
    log: edited('log', events.length ? byTime([...s.log, ...events]) : s.log),
    sales: edited('sales', sales.length ? byTime([...s.sales, ...sales]) : s.sales),
    noSales: edited('noSales', noSales.length ? byTime([...s.noSales, ...noSales]) : s.noSales) };
}
const byTime = <T,>(xs: T[]): T[] => xs.sort((a, b) => ((a as { at?: number }).at ?? 0) - ((b as { at?: number }).at ?? 0));

/** Changes only the fields the admin changed, on the agent's newest copy. A record the agent already took out stays out. */
function applyEdits<T>(list: RecordList, xs: T[], edits: RecordEdit[] = []): T[] {
  let out = xs;
  for (const e of edits) {
    if (e.list !== list) continue;
    const i = out.findIndex(x => recordKey(list, x) === e.key);
    if ('add' in e) { if (i < 0) out = byTime([...out, e.add as T]); continue; }
    if (i < 0) continue;
    if ('remove' in e) { out = out.filter((_, n) => n !== i); continue; }
    const next = { ...fields(out[i]), ...e.set };
    for (const k of e.unset ?? []) delete next[k];
    out = out.map((x, n) => (n === i ? next as T : x));
  }
  return out;
}
