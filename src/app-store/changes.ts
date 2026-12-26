// A result changed on another agent's Dispatch with View as (George, 2026-12-26). The old inbox only knows how to add,
// so an edit, a No prod or "Sold becomes Presented" was lost or arrived in halves. Each changed person is one ResultChange:
// the sale, no-sale, history lines and contact fields that belong together. It lands whole or not at all, and only while the
// agent's own copy still reads the way the sender saw it. Kept apart from the inbox (src/live/changeQueue.ts), so a screen
// still running older code never picks up half of one. Pure, tested in test/changes.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import { asWritten, type NoSaleRecord, type SaleRecord } from '../rules/results';
import { recordKey, sameRecord, type RecordList } from '../rules/records';

export interface RecordChange { list: RecordList; /** as the sender saw it; missing = added */ was?: object; /** missing = taken out */ now?: object }
export interface ResultChange {
  v: 2; id: string; at: number; contactId: string; name: string;
  /** field → as the sender saw it, and as it is now; left out = the field isn't there */
  contact?: Record<string, { was?: unknown; now?: unknown }>;
  records: RecordChange[];
}
export type Refusal = 'changed' | 'missing' | 'twice' | 'spouse' | 'contact';
/** What became of a change on the agent's screen. Saved with the agent's own data, so it is never applied twice. */
export interface Settled { id: string; why?: Refusal }
/** The most changes taken in at once. Every one needs its receipt in `settled` before any is taken off the queue. */
export const BATCH = 400;
/** Receipts kept: this batch, and one before it that may still be waiting because taking it off failed. */
const RECEIPTS = 2 * BATCH;

export const REFUSED: Record<Refusal, string> = {
  changed: 'It was changed on the agent’s own screen first.',
  missing: 'It is no longer in the agent’s results.',
  twice: 'There are two matching records, so it isn’t clear which one was meant.',
  spouse: 'The spouse’s policy was added or changed on the agent’s own screen.',
  contact: 'The contact was updated on the agent’s own screen first.',
};

type State = { contacts: Contact[]; log: LogEvent[]; sales: SaleRecord[]; noSales: NoSaleRecord[] };
type Obj = Record<string, unknown>;
const LISTS: RecordList[] = ['sales', 'noSales', 'log'];
const whose = (x: unknown) => String((x as { contactId?: string }).contactId ?? '');
const nul = (v: unknown) => (v === undefined ? null : v);
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Added, changed and removed records, pairing a changed one with what it was before. Untouched records are the same
 *  objects in both copies, so a long history costs nothing to compare. */
export function diffRecords(list: RecordList, a: object[], b: object[]): RecordChange[] {
  const inA = new Set(a), inB = new Set(b), out = new Map<string, object[]>(), changes: RecordChange[] = [];
  for (const x of a) if (!inB.has(x)) { const k = recordKey(list, x); out.set(k, [...(out.get(k) ?? []), x]); }
  for (const now of b) if (!inA.has(now)) {
    const was = out.get(recordKey(list, now))?.shift();
    if (!was) changes.push({ list, now });
    else if (!sameRecord(was, now)) changes.push({ list, was, now });
  }
  for (const left of out.values()) for (const was of left) changes.push({ list, was });
  return changes;
}

/** Whose results changed: any sale or no-sale, or a history line changed or taken out. `also` = people with a change
 *  already on its way, so everything about them stays in order. Everyone else goes through the inbox as before. */
export function resultChanges(a: State, b: State, also: ReadonlySet<string> = new Set()): ResultChange[] {
  const all = LISTS.flatMap(l => diffRecords(l, a[l], b[l]));
  const people = new Set(all.filter(r => r.list !== 'log' || r.was).map(r => whose(r.now ?? r.was)));
  const before = new Map(a.contacts.map(c => [c.id, c])), after = new Map(b.contacts.map(c => [c.id, c]));
  for (const id of also) if (all.some(r => whose(r.now ?? r.was) === id) || (before.has(id) && after.has(id) && before.get(id) !== after.get(id))) people.add(id);
  return [...people].flatMap(id => {
    const records = all.filter(r => whose(r.now ?? r.was) === id), o = before.get(id), n = after.get(id);
    const contact: NonNullable<ResultChange['contact']> = {};
    if (o && n && o !== n) for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
      const x = (o as unknown as Obj)[k], y = (n as unknown as Obj)[k];
      if (!sameRecord(x, y)) contact[k] = { ...(x === undefined ? {} : { was: x }), ...(y === undefined ? {} : { now: y }) };
    }
    if (!records.length && !Object.keys(contact).length) return [];
    const who = n ?? o ?? records.map(r => (r.now ?? r.was) as { who?: { first: string; last: string }; first?: string; last?: string }).map(r => r.who ?? r)[0];
    return [{ v: 2 as const, id: newId(), at: Date.now(), contactId: id, name: `${who?.first ?? ''} ${who?.last ?? ''}`.trim(), records,
      ...(Object.keys(contact).length ? { contact } : {}) }];
  });
}

const LINE = ' | ';
/** Notes grow on both sides. The sender's lines are added (or taken back out) and every line the agent wrote stays. */
export function mergeNotes(was: string, now: string, mine: string): string {
  if (mine === was) return now;
  const lines = (s: string) => s.split(LINE).map(x => x.trim()).filter(Boolean);
  const w = lines(was), n = lines(now), out = lines(mine);
  const minus = (xs: string[], ys: string[]) => { const left = [...ys]; return xs.filter(x => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; }); };
  for (const gone of minus(w, n)) { const i = out.lastIndexOf(gone); if (i >= 0) out.splice(i, 1); }
  for (const add of minus(n, w)) if (!out.includes(add)) out.push(add);
  return out.join(LINE);
}

const byTime = <T extends object>(xs: T[]): T[] => xs.sort((a, b) => ((a as { at?: number }).at ?? 0) - ((b as { at?: number }).at ?? 0));
const alone = (sales: SaleRecord[]) => new Set(sales.filter(s => s.spouse && !sales.some(m => !m.spouse && m.contactId === s.contactId && m.at === s.at)).map(s => recordKey('sales', s)));

/** One change on the agent's newest copy: the new copy, or why it was refused. Nothing is changed when it is refused. */
export function applyChange<T extends State>(s: T, ch: ResultChange): { state: T; why?: Refusal } {
  const lists: Record<RecordList, object[]> = { log: s.log, sales: s.sales, noSales: s.noSales };
  const at = (r: RecordChange) => { const k = recordKey(r.list, r.now ?? r.was!); return lists[r.list].filter(x => recordKey(r.list, x) === k); };
  // already here, e.g. the agent's screen closed after saving and before saying so
  const done = ch.records.length > 0 && ch.records.every(r => (r.now ? at(r).filter(x => sameRecord(x, r.now)).length === 1 : !at(r).some(x => r.list !== 'log' || sameRecord(x, r.was))));
  if (!done) for (const r of ch.records) {
    const have = at(r), i = lists[r.list].findIndex(x => sameRecord(x, r.was ?? r.now));
    if (r.list !== 'log' && have.length > 1) return { state: s, why: 'twice' };
    if (!r.was) {
      if (i >= 0) continue;                                              // the same record queued twice
      if (have.length && r.list !== 'log') return { state: s, why: 'changed' };
      lists[r.list] = byTime([...lists[r.list], r.now!]);
      continue;
    }
    if (i < 0) return { state: s, why: have.length ? 'changed' : 'missing' };
    lists[r.list] = r.now ? lists[r.list].map((x, n) => (n === i ? r.now! : x)) : lists[r.list].filter((_, n) => n !== i);
  }
  const sales = lists.sales as SaleRecord[], before = alone(s.sales);
  if ([...alone(sales)].some(k => !before.has(k))) return { state: s, why: 'spouse' };

  let contacts = s.contacts;
  const mine = ch.contact && s.contacts.find(c => c.id === ch.contactId) as unknown as Obj | undefined;
  if (mine) {
    const next: Obj = { ...mine };
    for (const [k, { was, now }] of Object.entries(ch.contact!)) {
      if (k === 'notes') { next.notes = mergeNotes(String(was ?? ''), String(now ?? ''), String(mine.notes ?? '')); continue; }
      if (!sameRecord(nul(mine[k]), nul(now)) && !sameRecord(nul(mine[k]), nul(was))) { if (done) continue; return { state: s, why: 'contact' }; }
      if (now === undefined) delete next[k]; else next[k] = now;
    }
    contacts = s.contacts.map(c => (c.id === ch.contactId ? next as unknown as Contact : c));
  }
  return { state: { ...s, contacts, log: lists.log, sales, noSales: lists.noSales } as T };
}

/** Every waiting change, oldest first. Ones the agent's data already settled are left alone. */
export function applyChanges<T extends State & { settled?: Settled[] }>(s: T, waiting: ResultChange[]): T {
  let state = s;
  const settled = new Map((s.settled ?? []).map(x => [x.id, x])), before = settled.size;
  for (const ch of waiting) {
    const had = settled.get(ch.id);
    if (had) { settled.delete(ch.id); settled.set(ch.id, had); continue; }   // still waiting: its receipt counts as new
    const r = applyChange(state, ch);
    state = r.state; settled.set(ch.id, r.why ? { id: ch.id, why: r.why } : { id: ch.id });
  }
  return settled.size === before ? s : { ...state, settled: [...settled.values()].slice(-RECEIPTS) };
}

const usd = (n = 0) => `$${Math.round(n).toLocaleString('en-US')}`;
/** A change in words, so it can be made again: "Sale of $1,200 Trial changed to $1,800 Standard". */
export function changeText(ch: ResultChange): string {
  const pick = <T,>(k: 'was' | 'now', list: RecordList) => ch.records.filter(r => r.list === list && r[k]).map(r => r[k] as T);
  const sale = (s: SaleRecord) => `${usd(asWritten(s).alp)} ${s.alpType}${s.spouse ? ' (spouse)' : ''}${s.declined ? ', declined' : s.noProd ? ', No prod' : ''}`;
  const was = pick<SaleRecord>('was', 'sales').map(sale).join(' and '), now = pick<SaleRecord>('now', 'sales').map(sale).join(' and ');
  const hadNo = pick('was', 'noSales').length > 0, no = pick('now', 'noSales').length > 0;
  if (was && now) return `Sale of ${was} changed to ${now}`;
  if (now) return `${hadNo ? 'Presented, no sale changed to sold' : 'Sale added'}: ${now}`;
  if (was) return `Sale of ${was} ${no ? 'changed to Presented, no sale' : 'taken out'}`;
  if (no) return hadNo ? 'No-sale details changed' : 'Changed to Presented, no sale';
  return hadNo ? 'No-sale taken out' : 'History or contact details changed';
}
