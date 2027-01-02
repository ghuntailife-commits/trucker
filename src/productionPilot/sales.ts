// George's own saved Dispatch sales, read only (T-030). A close can carry two people on two policies. Each keeps its own
// amount and its own permanent id. Nothing in here can change a sale, and only the fields below ever leave the server.
import { SOURCE_LABEL, type SaleRecord } from '../rules/results';
import { prodMonth } from '../rules/prodMonth';
import { canonical, dayOf, isMonth, toCents } from './basics';
import { hasData, type Doc } from './doc';

/** The few facts the pilot needs from one saved sale. Phone, email, notes and coverage are never read out. */
export interface SaleFact {
  at: number; contactId: string; spouse: boolean; name: string; from: string; type: 'Standard' | 'Trial';
  /** Cents. `original` is what was sold. `countable` is 0 while Dispatch has it as No prod or Declined. */
  original: number; countable: number; noProdAt: number | null; declinedAt: number | null;
  /** The production month picked for it in Dispatch, and the moment it counts at. Null = the day it was sold. */
  month: string | null; countsAt: number | null;
}

type Loose = Partial<SaleRecord> & { trialAlp?: number; standardAlp?: number };
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Saved sales as facts. A row that can't be read is counted, so it is never dropped quietly. */
export function saleFacts(rows: unknown): { facts: SaleFact[]; unreadable: number } {
  if (!Array.isArray(rows)) throw new Error('The saved sales are not a list');
  const facts: SaleFact[] = [];
  let unreadable = 0;
  for (const r of rows as Loose[]) {
    const old = r?.standardAlp || r?.trialAlp || 0, alp = r?.alp ?? old, sold = (r?.declined ?? r?.noProd)?.alp ?? alp;
    if (!r || !num(r.at) || typeof r.contactId !== 'string' || !r.contactId || !num(alp) || !num(sold)) { unreadable++; continue; }
    facts.push({
      at: r.at, contactId: r.contactId, spouse: !!r.spouse, name: [r.who?.first, r.who?.last].map(x => x?.trim()).filter(Boolean).join(' ') || 'No name on this sale',
      from: r.source ? SOURCE_LABEL[r.source] ?? 'Other source' : 'Your list', type: r.alpType ?? (r.standardAlp ? 'Standard' : 'Trial'),
      original: toCents(sold), countable: r.noProd || r.declined ? 0 : toCents(alp), noProdAt: r.noProd?.at ?? null, declinedAt: r.declined?.at ?? null,
      month: r.prodMonth && isMonth(r.prodMonth) ? r.prodMonth : null, countsAt: r.prodAt ?? null,
    });
  }
  return { facts, unreadable };
}

/** Why a sale's ALP doesn't count in Dispatch, or '' when it does. */
export const offWhy = (f?: Pick<SaleFact, 'noProdAt' | 'declinedAt'>) => (f?.declinedAt ? 'Declined' : f?.noProdAt ? 'No prod' : '');

/**
 * Why a person on a sale can't be linked yet. `twins`: two different people share one spot, so each needs one confirmation.
 * `copies`: the same entry is saved twice, so nothing can tell them apart until Results is fixed. `clash`: two sales claim
 * the same record, for example when a sale that moved comes back. `renamed`: the name in this spot is not the name the
 * saved record was made for, so the record stays apart until George says who it is.
 */
export type Hold = 'twins' | 'copies' | 'noMain' | 'clash' | 'renamed';
export interface Insured extends SaleFact {
  /** Where the person sits in Dispatch today. */
  spot: string;
  /** The permanent id everything in the pilot hangs on. Null while held. */
  id: string | null; hold: Hold | null;
  /** The saved record this person might own. It stays held, under its own name, until confirmed. */
  claims?: string;
  /** False on a copy: Dispatch saved the same person twice in one spot, so the second amount is not a second policy. */
  counted: boolean;
  /** Looks like an earlier sale entered again: same person, type and amount within a day. Counted, with a warning. */
  again: boolean;
}
export interface Close { key: string; soldAt: number; day: string; month: string; moved: boolean; from: string; insureds: Insured[]; closes: number }

const spotOf = (f: SaleFact) => `${f.contactId}|${f.at}|${f.spouse ? 's' : 'p'}`;
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** Names one of several people saved in the same spot. */
const twinOf = (f: SaleFact) => `${spotOf(f)}|${tidy(f.name)}`;

/** The production month a sale is assigned to: the month picked in Dispatch, else the one its date falls in (January 2027 starts Dec 21). */
export function assignedMonth(f: Pick<SaleFact, 'at' | 'month' | 'countsAt'>, tz: string): string {
  if (f.month) return f.month;
  const p = prodMonth(f.countsAt ?? f.at, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}`;
}

/**
 * Group sales into closes and give each person their id. `doc.links` holds the matches George confirmed: today's spot → the
 * id it already had. A spot whose name changed never picks up the old record by itself. Row order never matters.
 */
export function closesFrom(facts: SaleFact[], doc: Doc, tz: string): Close[] {
  const { links } = doc, spots = new Map<string, SaleFact[]>(), groups = new Map<string, SaleFact[]>();
  for (const f of facts) {
    const s = spotOf(f), g = `${f.contactId}|${f.at}`;
    spots.set(s, [...(spots.get(s) ?? []), f]); groups.set(g, [...(groups.get(g) ?? []), f]);
  }
  const people = (f: SaleFact, group: SaleFact[]): Insured => {
    const here = spots.get(spotOf(f))!;
    const other = (id: string) => hasData(doc, id) && !!doc.labels[id] && tidy(doc.labels[id].name) !== tidy(f.name);
    const held = (spot: string, id: string, hold: Hold | null): Insured => ({ ...f, spot, counted: true, again: false, ...(other(id) ? { id: null, hold: 'renamed', claims: id } : { id, hold }) });
    if (here.length === 1) return held(spotOf(f), links[spotOf(f)] ?? spotOf(f), f.spouse && !group.some(x => !x.spouse) ? 'noMain' : null);
    const spot = twinOf(f), copies = here.filter(x => twinOf(x) === spot);
    if (copies.length === 1) return links[spot] ? held(spot, links[spot], null) : { ...f, spot, id: null, hold: 'twins', counted: true, again: false };
    // an exact copy counts once. When the copies disagree, none of them is a confirmed amount
    const owner = [links[spot], links[spotOf(f)] ?? spotOf(f)].find(id => id && hasData(doc, id) && !other(id));
    return { ...f, spot, id: null, hold: 'copies', ...(owner ? { claims: owner } : {}), counted: copies.every(x => canonical(x) === canonical(f)) && copies[0] === f, again: false };
  };
  const all = new Map(facts.map(f => [f, people(f, groups.get(`${f.contactId}|${f.at}`)!)])), claimed = new Map<string, number>();
  const wants = (i: Insured) => i.id ?? (i.hold === 'renamed' ? i.claims! : null);
  for (const i of all.values()) { const id = wants(i); if (id) claimed.set(id, (claimed.get(id) ?? 0) + 1); }
  for (const [f, i] of all) { const id = wants(i); if (id && claimed.get(id)! > 1) all.set(f, { ...i, id: null, hold: 'clash', claims: id }); }
  // the same sale entered again later that day. `links` on its spot means George said it is a real second sale
  const inOrder = [...all].sort(([a], [b]) => a.at - b.at || spotOf(a).localeCompare(spotOf(b)));
  for (const [f, i] of inOrder) if (!links[i.spot] && i.hold !== 'copies' && inOrder.some(([g]) => g.at < f.at && f.at - g.at < 86_400_000 && g.contactId === f.contactId && g.spouse === f.spouse && g.type === f.type && g.original === f.original && tidy(g.name) === tidy(f.name))) all.set(f, { ...all.get(f)!, again: true });
  return [...groups].map(([key, g]) => {
    const sorted = [...g].sort((a, b) => Number(a.spouse) - Number(b.spouse) || a.name.localeCompare(b.name) || a.original - b.original), main = sorted[0];
    const month = assignedMonth(main, tz);
    return { key, soldAt: main.at, day: dayOf(main.at, tz), month, moved: month !== assignedMonth({ at: main.at, month: null, countsAt: null }, tz), from: main.from,
      insureds: sorted.map(f => all.get(f)!), closes: new Set(g.filter(f => !f.spouse).map(f => all.get(f)!.spot)).size };
  }).sort((a, b) => b.soldAt - a.soldAt || a.key.localeCompare(b.key));
}

/** One close as one month sees it. A spouse assigned to another month is listed there, and only there. */
export interface MonthClose extends Close { /** Everyone on the close, in any month. */ people: number }
export const salesIn = (closes: Close[], month: string | null, tz: string): MonthClose[] =>
  closes.map(c => ({ ...c, people: c.insureds.length, insureds: month ? c.insureds.filter(i => assignedMonth(i, tz) === month) : c.insureds })).filter(c => c.insureds.length);

/**
 * What Dispatch has as submitted for one production month, added up from exactly the people salesIn lists. A couple is one
 * close with two amounts. `copies` was saved twice and is left out. `again` looks entered twice and is still counted.
 */
export function submitted(closes: Close[], month: string, tz: string) {
  const none = () => ({ rows: 0, original: 0, countable: 0 }), t = { closes: 0, insureds: 0, original: 0, countable: 0, standard: 0, trial: 0, noProd: 0, declined: 0, copies: none(), again: none() };
  const mains = new Set<string>(), people = new Set<string>();
  for (const c of salesIn(closes, month, tz)) for (const i of c.insureds) {
    people.add(i.spot); if (!i.spouse) mains.add(i.spot);
    for (const x of [!i.counted && t.copies, i.again && t.again]) if (x) { x.rows++; x.original += i.original; x.countable += i.countable; }
    if (!i.counted) continue;
    t.original += i.original; t.countable += i.countable; t.noProd += i.noProdAt ? 1 : 0; t.declined += i.declinedAt ? 1 : 0;
    t[i.type === 'Standard' ? 'standard' : 'trial'] += i.countable;
  }
  return { ...t, closes: mains.size, insureds: people.size };
}
