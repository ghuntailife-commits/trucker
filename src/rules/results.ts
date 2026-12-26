// Result forms (brief section 7): the Sold and "Presented, not sold" popups, checked and turned into
// a Sales / No Sales row plus the dated note on the contact. Same fields, checks and note text as the v27 sheet.
import { DAY_MS, md } from './time';

export const OBJECTIONS = ['Price', 'Needs to Think', 'Spouse / Family', 'Existing Coverage', 'Trust / Skepticism',
  'Timing', 'Affordability',
  // George, 2026-11-27: more reasons
  'Uninsurable (health)', 'Not eligible (age, state, job)', 'No bank account / payment method', 'Lost job / income change',
  'Wants to shop around', 'Bad past experience with insurance', 'Not interested', 'Other'] as const;

export type AlpType = 'Trial' | 'Standard';
/** Where a sale came from when it wasn't one of the agent's own list contacts (George, 2026-11-26). */
export type SaleSource = 'company' | 'referral' | 'other';
export const SOURCE_LABEL: Record<SaleSource, string> = { company: 'Company lead', referral: 'Referral', other: 'Other source' };

export interface SaleForm { type: string; alp: string; monthly: string; wholeLife: string; adb: string; email: string; note: string }
export interface SaleRecord {
  at: number; contactId: string; alpType: AlpType; alp: number; monthly: number; wholeLife: number; adb: number;
  email: string; note: string; calledInto: boolean;
  /** Name, phone, company and list at the time of the sale, so reports still read right if the contact changes. */
  who?: { first: string; last: string; phone: string; company: string; list: string };
  /** Set for sales entered by hand from Results: company leads, referrals and the like. */
  source?: SaleSource;
  /** Counts for a different production month than the day it was sold (George, 2026-12-03: sales that take a while
   *  to go through). prodMonth = 'YYYY-MM'; prodAt = the moment it counts at, inside that month. */
  prodMonth?: string; prodAt?: number;
  /** The spouse's own policy, signed in the same meeting as the contact's (George, 2026-12-10: a husband on Trial and
   *  his wife on Standard, one application). Its own record so ALP, Trial and Standard add up on their own; `who`
   *  holds the spouse's name. It is not a second presentation or a second close. */
  spouse?: boolean;
  /** No prod (George, 2026-12-16): the policy is in force but the company doesn't count it toward production. The sale
   *  stays a sale (a close); its ALP is set to 0 so no ALP total counts it, and the real ALP is kept here to restore. */
  noProd?: { at: number; alp: number };
  /** Declined in underwriting (George, 2026-12-26). The sale stays in the logs marked declined, and its ALP and monthly
   *  premium are 0 so no total counts them. The real numbers are kept here to put back. */
  declined?: { at: number; alp: number; monthly: number };
  /** Rated in underwriting: a Trial that came back Standard with a different premium or coverage (George, 2026-12-26).
   *  `from` is what was applied for. */
  rated?: { at: number; from: PolicyNumbers };
}
export type PolicyNumbers = Pick<SaleRecord, 'alp' | 'monthly' | 'wholeLife' | 'adb'>;

/** Marks a sale No prod (ALP 0, the real ALP kept) or counts it again. */
export function withNoProd(s: SaleRecord, on: boolean, now: number): SaleRecord {
  if (on) return s.noProd ? s : { ...s, alp: 0, noProd: { at: now, alp: s.alp } };
  if (!s.noProd) return s;
  const { noProd, ...rest } = s;
  return { ...rest, alp: noProd.alp };
}

/** Marks a sale declined, or takes that back. A No prod sale that is declined goes back to its real ALP if it's undone. */
export function withDeclined(s: SaleRecord, on: boolean, now: number): SaleRecord {
  if (on) { if (s.declined) return s; const r = withNoProd(s, false, now); return { ...r, alp: 0, monthly: 0, declined: { at: now, alp: r.alp, monthly: r.monthly } }; }
  if (!s.declined) return s;
  const { declined, ...rest } = s;
  return { ...rest, alp: declined.alp, monthly: declined.monthly };
}
/** The sale as written: its real ALP and premium, whether or not they count. */
export const asWritten = (s: SaleRecord): SaleRecord => withNoProd(withDeclined(s, false, 0), false, 0);

/** Did underwriting rate it? A Trial that becomes Standard with another premium or coverage. */
export const wasRated = (before: Pick<SaleRecord, 'alpType'> & PolicyNumbers, after: Pick<SaleRecord, 'alpType'> & PolicyNumbers): boolean =>
  before.alpType === 'Trial' && after.alpType === 'Standard' && (['alp', 'monthly', 'wholeLife', 'adb'] as const).some(k => before[k] !== after[k]);
/** "$100.00 to $130.00 a month, $25,000 to $20,000 whole life": only what changed. */
export function ratedText(from: PolicyNumbers, to: PolicyNumbers): string {
  const usd = (n: number, cents = false) => '$' + n.toLocaleString('en-US', cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  const line = (a: number, b: number, what: string, cents = false) => (a === b ? null : `${a ? usd(a, cents) : 'none'} to ${b ? usd(b, cents) : 'none'} ${what}`);
  return [line(from.monthly, to.monthly, 'a month', true), line(from.wholeLife, to.wholeLife, 'whole life'), line(from.adb, to.adb, 'ADB'), from.monthly === to.monthly ? line(from.alp, to.alp, 'ALP') : null].filter(Boolean).join(', ');
}

/** The spouse part of a Sold form: their name and their own policy. */
export interface SpouseSale { first: string; last: string; sale: Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'> }

/** The spouse's sale record, saved next to the contact's own sale (same time, same contact, same production month). */
export function spouseRecord(main: SaleRecord, sp: SpouseSale): SaleRecord {
  const w = main.who;
  return { ...sp.sale, at: main.at, contactId: main.contactId, calledInto: main.calledInto, spouse: true,
    ...(main.prodMonth ? { prodMonth: main.prodMonth, prodAt: main.prodAt } : {}),
    who: { first: sp.first.trim(), last: sp.last.trim() || w?.last || '', phone: w?.phone ?? '', company: w?.company ?? '', list: w?.list ?? '' } };
}

/** A household's sales count once as a sale (a close); the spouse's policy only adds its ALP. */
export const isClose = (s: { spouse?: boolean }) => !s.spouse;

/** The spouse sale that goes with a contact's sale: same contact, saved at the same moment. */
export const spouseOf = (sales: SaleRecord[], main: SaleRecord) =>
  main.spouse ? undefined : sales.find(x => x.spouse && x.contactId === main.contactId && x.at === main.at);

/** When a sale counts for production: its chosen month, else the day it was sold. */
export const pAt = (s: { at: number; prodAt?: number }): number => s.prodAt ?? s.at;

/** A sale from outside the agent's lists, ready to save. The client's name goes in `who`; there is no contact behind it. */
export function outsideSale(f: { source: SaleSource; first: string; last: string; phone: string; company: string; at: number; id: string },
  sale: Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'>): { error: string } | { ok: SaleRecord } {
  const first = f.first.trim(), last = f.last.trim();
  if (!first && !last) return { error: "Enter the client's name." };
  return { ok: { ...sale, at: f.at, contactId: `out-${f.id}`, calledInto: false, source: f.source,
    who: { first, last, phone: f.phone.trim(), company: f.company.trim(), list: SOURCE_LABEL[f.source] } } };
}

export interface NoSaleForm { objections: string[]; reason: string; followUp: string; followUpNote: string }
export interface NoSaleRecord {
  at: number; contactId: string; objections: string[]; reason: string; followUp: string; followUpNote: string; calledInto: boolean;
  who?: { first: string; last: string; phone: string; company: string; list: string };
  /** Saved on a follow-up call after the presentation, not a new presentation (George, 2026-11-27). */
  again?: boolean;
}

/** "$1,200.50" → 1200.5. null when it isn't a plain dollar amount (at most 2 decimals). */
export function money(v: string | number | null | undefined): number | null {
  const x = String(v ?? '').replace(/[$,\s]/g, '');
  const k = /^(\d+(?:\.\d+)?)([km])$/i.exec(x);   // "25k", "1.5m" (George, 2026-11-27)
  if (k) return Math.round(parseFloat(k[1]) * (k[2].toLowerCase() === 'k' ? 1_000 : 1_000_000) * 100) / 100;
  if (!/^\d+(\.\d{1,2})?$/.test(x)) return null;
  return Math.round(parseFloat(x) * 100) / 100;
}

export const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());

export function checkSale(f: SaleForm): { error: string } | { ok: Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'> } {
  if (f.type !== 'Trial' && f.type !== 'Standard') return { error: 'Pick Trial or Standard for the ALP.' };
  const alp = money(f.alp), mo = money(f.monthly), wl = money(f.wholeLife);
  const adb = String(f.adb ?? '').trim() === '' ? 0 : money(f.adb);
  if (alp === null || alp <= 0) return { error: 'Enter the trial or standard ALP as a dollar amount, e.g. 1200.' };
  if (mo === null || mo <= 0) return { error: 'Enter the monthly premium as a dollar amount, e.g. 100.' };
  if (wl === null || wl <= 0) return { error: 'Enter the whole life coverage amount as dollars, e.g. 25000.' };
  if (adb === null || adb < 0) return { error: 'Enter the ADB amount as dollars, e.g. 25000 (or leave it blank for none).' };
  const email = String(f.email ?? '').trim();
  if (email && !isEmail(email)) return { error: 'That email does not look right.' };
  return { ok: { alpType: f.type, alp, monthly: mo, wholeLife: wl, adb, email, note: String(f.note ?? '').trim() } };
}

const usd2 = (n: number) => '$' + n.toFixed(2);
const usd0 = (n: number) => '$' + n.toFixed(0);

/** The dated line added to the contact's notes (same text as v27). */
/** The note line for the spouse's policy. */
export function spouseNote(sp: SpouseSale, now: number, tz: string): string {
  return saleNote(sp.sale, now, tz).replace(': Sold - ', `: Spouse ${[sp.first.trim(), sp.last.trim()].filter(Boolean).join(' ')} also sold - `);
}

export function saleNote(s: Pick<SaleRecord, 'alpType' | 'alp' | 'monthly' | 'wholeLife' | 'adb'>, now: number, tz: string): string {
  return `${md(now, tz)}: Sold - ${s.alpType} ALP ${usd2(s.alp)}, monthly premium ${usd2(s.monthly)}, whole life ${usd0(s.wholeLife)}`
    + (s.adb > 0 ? `, ADB ${usd0(s.adb)}` : ', no ADB');
}

/** A sale is dated at its appointment time when that was in the last 7 days, otherwise when it was entered. */
export function saleDate(apptAt: number | null | undefined, now: number): number {
  return apptAt != null && apptAt <= now && now - apptAt <= 7 * DAY_MS ? apptAt : now;
}

export function checkNoSale(f: NoSaleForm): { error: string } | { ok: Omit<NoSaleRecord, 'at' | 'contactId' | 'calledInto'> } {
  const objections = OBJECTIONS.filter(o => (f.objections ?? []).includes(o));
  const reason = String(f.reason ?? '').trim();
  if (!objections.length && !reason) return { error: 'Pick at least one objection, or write what stopped the sale.' };
  const fu = String(f.followUp ?? '').trim();
  if (fu && !/^\d{4}-\d{2}-\d{2}$/.test(fu)) return { error: 'Pick the follow-up date from the calendar.' };
  return { ok: { objections, reason, followUp: fu, followUpNote: String(f.followUpNote ?? '').trim() } };
}

export function noSaleNote(n: Pick<NoSaleRecord, 'objections' | 'reason' | 'followUp' | 'followUpNote'>, now: number, tz: string): string {
  const fu = n.followUp ? n.followUp.split('-').map(Number) : null;
  return `${md(now, tz)}: Presented, no sale`
    + (n.objections.length ? ' - ' + n.objections.join(', ') : '')
    + (n.reason ? ' - ' + n.reason : '')
    + (fu ? ` - follow up ${fu[1]}/${fu[2]}` : '')
    + (n.followUpNote ? ` (${n.followUpNote})` : '');
}

/** ALP counted toward totals (one ALP per sale, trial or standard). */
export const saleAlp = (s: { alp?: number; trialAlp?: number; standardAlp?: number }) =>
  s.alp ?? ((s.trialAlp ?? 0) + (s.standardAlp ?? 0));
