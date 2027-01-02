// Changing a result after the fact, from a card on the Appointments page: "it was presented, not sold" becomes "sold",
// a no-show turns out to have shown up, a sale was keyed in wrong. The old record is taken out and the new one is put
// in at the same time, so Results, the Sales list and the Activity Log all read as if it had been entered right.
// The contact keeps a dated note of the change, and its current tag only moves when that result is still its latest.
import type { Contact, LogEvent } from './types';
import { TAGS, tagKind } from './tags';
import { addNote } from './engine';
import { md, mdTime } from './time';
import { recordKey, sameRecord, type RecordList } from './records';
import { asWritten, ratedText, saleNote, noSaleNote, spouseNote, spouseOf, spouseRecord, withDeclined, withNoProd, type SaleRecord, type NoSaleRecord, type SpouseSale } from './results';

export type AmendFrom = 'sold' | 'presented' | 'noshow';
export type AmendTo = 'sold' | 'presented' | 'noshow' | 'scheduled';
export interface AmendState { contacts: Contact[]; log: LogEvent[]; sales: SaleRecord[]; noSales: NoSaleRecord[] }
/** Which result is being changed: a sale or no-sale by its index, or a no-show by its Activity Log index. `held` is the
 *  record itself, kept from the moment it was opened, because the index can point at someone else by the time it's saved. */
export interface AmendTarget { from: AmendFrom; index: number; held?: Held }
export interface Held { rec: SaleRecord | NoSaleRecord | LogEvent; /** the spouse's policy with a sale; null = none */ spouse?: SaleRecord | null }
const LIST: Record<AmendFrom, RecordList> = { sold: 'sales', presented: 'noSales', noshow: 'log' };
const WHAT: Record<AmendFrom, string> = { sold: 'sale', presented: 'no-sale', noshow: 'no-show' };
type Lists = Pick<AmendState, 'log' | 'sales' | 'noSales'>;

/** Holds on to the record a change starts from. */
export function holdTarget(st: Lists, t: AmendTarget): AmendTarget {
  const rec = st[LIST[t.from]][t.index];
  return rec ? { ...t, held: { rec, ...(t.from === 'sold' ? { spouse: spouseOf(st.sales, rec as SaleRecord) ?? null } : {}) } } : t;
}
/** Where a held record is now. Refused when it was changed, is gone, or two records match (George, 2026-12-26). */
export function findHeld(st: Lists, from: AmendFrom, held: Held): { index: number } | { error: string } {
  const list = LIST[from], key = recordKey(list, held.rec);
  const at = (st[list] as object[]).flatMap((x, i) => (recordKey(list, x) === key && (from !== 'noshow' || tagKind((x as LogEvent).tag) === 'noshow') ? [i] : []));
  if (!at.length) return { error: `That ${WHAT[from]} is no longer there. Nothing was changed.` };
  if (at.length > 1) return { error: `There are two copies of that ${WHAT[from]}, so nothing was changed.` };
  const now = st[list][at[0]];
  if (!sameRecord(now, held.rec)) return { error: `That ${WHAT[from]} changed after you opened it, so nothing was saved. Open it again to see the latest.` };
  if (from === 'sold' && held.spouse !== undefined && !sameRecord(spouseOf(st.sales, now as SaleRecord) ?? null, held.spouse))
    return { error: 'The spouse’s policy on that sale changed after you opened it, so nothing was saved. Open it again to see the latest.' };
  return { index: at[0] };
}
export interface AmendForm {
  sale?: Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'>;
  noSale?: Omit<NoSaleRecord, 'at' | 'contactId' | 'calledInto'>;
  when?: number;
  /** Add the spouse's own policy to this sale (George, 2026-12-10). */
  spouse?: SpouseSale;
  /** Mark this sale declined (true) or no longer declined (false). Left out = as it was. */
  declined?: boolean;
  /** The change came from an underwriting rating. Left out = as it was. */
  rated?: boolean;
}

const NAME: Record<AmendFrom | AmendTo, string> = { sold: 'Sold', presented: 'Presented, no sale', noshow: 'No-show', scheduled: 'Booked again' };
const TAG_OF: Record<AmendTo, string> = { sold: TAGS.sold, presented: TAGS.presented, noshow: TAGS.noshow, scheduled: TAGS.scheduled };
const KIND_OF: Record<AmendFrom, string[]> = { sold: ['sold'], presented: ['presented', 'sold'], noshow: ['noshow'] };

const pickNumbers = ({ alp, monthly, wholeLife, adb }: SaleRecord) => ({ alp, monthly, wholeLife, adb });
/** The dated line on the contact when a sale is declined, or that is taken back. */
export function declinedNote(s: SaleRecord, now: number, tz: string): string {
  const w = asWritten(s), whose = s.spouse && s.who ? `${s.who.first}\u2019s ` : '';
  return `${md(now, tz)}: ${s.declined ? 'Declined in underwriting' : 'No longer declined'} - ${whose}${w.alpType} ALP $${w.alp.toFixed(2)}, sold ${md(s.at, tz)}`;
}

/** The Activity Log tag row that goes with a sale or no-sale: same contact, matching tag, closest in time (within 8 days). */
function matchingTag(log: LogEvent[], contactId: string, kinds: string[], at: number): number {
  let best = -1, gap = 8 * 86_400_000;
  log.forEach((e, i) => {
    if (e.kind !== 'Tag' || e.contactId !== contactId || !kinds.includes(tagKind(e.tag))) return;
    const g = Math.abs(e.at - at);
    if (g < gap) { gap = g; best = i; }
  });
  return best;
}

export function amendResult(st: AmendState, target: AmendTarget, to: AmendTo, form: AmendForm, now: number, tz: string):
  { error: string } | { state: AmendState; message: string } {
  const { from } = target, found = target.held ? findHeld(st, from, target.held) : { index: target.index };
  if ('error' in found) return found;
  const { index } = found;
  let log = [...st.log], sales = [...st.sales], noSales = [...st.noSales];
  let at: number, contactId: string, calledInto = false, reach = false;
  let who: SaleRecord['who'];
  let spouseRec = false;   // editing the spouse's own policy
  let was: SaleRecord | undefined;   // an edited No prod or declined sale stays that way, and keeps where it came from

  // 1. take the old result out
  if (from === 'sold') {
    const s = sales[index]; if (!s) return { error: 'That sale is no longer there.' };
    ({ at, contactId, calledInto } = s); who = s.who; was = s;
    sales.splice(index, 1);
    // a sale that is no longer a sale takes the spouse's policy with it
    if (to !== 'sold' && !s.spouse) sales = sales.filter(x => !(x.spouse && x.contactId === s.contactId && x.at === s.at));
    if (s.spouse) spouseRec = true;
  } else if (from === 'presented') {
    const n = noSales[index]; if (!n) return { error: 'That no-sale is no longer there.' };
    ({ at, contactId, calledInto } = n); who = n.who;
    noSales.splice(index, 1);
  } else {
    const e = log[index]; if (!e || tagKind(e.tag) !== 'noshow') return { error: 'That no-show is no longer there.' };
    ({ at, contactId } = e);
  }
  const ti = from === 'noshow' ? index : spouseRec ? -1 : matchingTag(log, contactId, from === 'sold' ? ['sold'] : ['presented'], at);
  const old = ti >= 0 ? log[ti] : undefined;
  if (old) { reach = !!old.reach; log.splice(ti, 1); }

  const c = st.contacts.find(x => x.id === contactId);
  if (!who && c) who = { first: c.first, last: c.last, phone: c.phone || c.backup, company: c.company, list: c.list };
  if (form.spouse && sales.some(x => x.spouse && x.contactId === contactId && x.at === at)) return { error: 'That sale already has the spouse’s policy. Nothing was changed.' };
  if (to === 'sold' && !form.sale) return { error: 'Fill in the sale first.' };
  if (to === 'presented' && !form.noSale) return { error: 'Fill in what stopped the sale first.' };
  if (to === 'scheduled' && form.when == null) return { error: 'Pick the new appointment time.' };

  // 2. put the new one in, dated when the old one was
  const tagRow = (tag: string, t: number): LogEvent => ({ at: t, contactId, list: old?.list ?? who?.list ?? c?.list ?? '',
    first: old?.first ?? who?.first ?? '', last: old?.last ?? who?.last ?? '', phone: old?.phone ?? who?.phone ?? '',
    kind: 'Tag', count: 1, tag, dials: old?.dials ?? c?.dials ?? 0, reach });
  let line = '';
  if (to === 'sold') {
    const fresh: SaleRecord = { ...form.sale!, at, contactId, calledInto, who, ...(spouseRec ? { spouse: true } : {}) };
    if (was?.source) fresh.source = was.source;
    const rated = form.rated === false ? undefined : form.rated && was ? { at: now, from: pickNumbers(asWritten(was)) } : was?.rated;
    if (rated) fresh.rated = rated;
    const declined = form.declined ?? !!was?.declined;
    const main = declined ? withDeclined(fresh, true, was?.declined?.at ?? now) : was?.noProd ? withNoProd(fresh, true, was.noProd.at) : fresh;
    sales.push(main);
    if (form.spouse && !spouseRec) sales.push(spouseRecord(main, form.spouse));
    if (!spouseRec) log.push(tagRow(TAGS.sold, old?.at ?? at));
    line = saleNote(form.sale!, at, tz) + (form.spouse && !spouseRec ? ' | ' + spouseNote(form.spouse, at, tz) : '');
    if (form.rated && rated) line += ` (rated: ${ratedText(rated.from, form.sale!)})`;
    if (declined && !was?.declined) line = declinedNote(main, now, tz);
    else if (!declined && was?.declined) line += ' (no longer declined)';
    if (spouseRec) line = line.replace(': Sold - ', `: Spouse ${[who?.first, who?.last].filter(Boolean).join(' ')} sold - `);
  } else if (to === 'presented') {
    noSales.push({ ...form.noSale!, at, contactId, calledInto, who });
    log.push(tagRow(TAGS.presented, old?.at ?? at));
    line = noSaleNote(form.noSale!, at, tz);
  } else if (to === 'noshow') {
    log.push(tagRow(TAGS.noshow, old?.at ?? at));
    line = `${md(at, tz)}: No-showed (appt ${mdTime(at, tz)})`;
  }
  sales = sales.sort((a, b) => a.at - b.at); noSales = noSales.sort((a, b) => a.at - b.at); log = log.sort((a, b) => a.at - b.at);

  // 3. the contact: a dated note always; the tag only when this result is still the latest thing that happened
  let contacts = st.contacts;
  if (c) {
    const same = from === to ? 'Result edited' : `Result changed from ${NAME[from]} to ${NAME[to]}`;
    let x: Contact = { ...c, notes: addNote(c.notes, `${md(now, tz)}: ${same} (${md(at, tz)})`) };
    if (line) x.notes = addNote(x.notes, line);
    const latest = KIND_OF[from].includes(tagKind(c.tag));
    if (to === 'scheduled') x = { ...x, tag: TAGS.scheduled, callAt: form.when!, confirmedAt: null, noShowTries: 0, callbackTries: 0 };
    else if (latest) x = { ...x, tag: TAG_OF[to], callAt: null, confirmedAt: null, noShowTries: 0, callbackTries: 0 };
    if (form.sale?.email) x.email = form.sale.email;
    contacts = st.contacts.map(y => (y.id === c.id ? x : y));
  }
  const name = who ? `${who.first} ${who.last}` : c ? `${c.first} ${c.last}` : 'Contact';
  const message = from === to ? `${name}: ${NAME[to].toLowerCase()} updated.` : `${name}: changed from ${NAME[from].toLowerCase()} to ${NAME[to].toLowerCase()}.`;
  return { state: { contacts, log, sales, noSales }, message };
}
