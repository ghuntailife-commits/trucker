// The POS call guide (George, 2026-12-29): which brief fits an insured person, which opening to use, and the phone script
// filled in from their policy. The words live in text.json, copied exactly from the "Dispatch handoff" tab George sent.
// Everything here is worked out from the policy page. A missing fact leaves its line out; nothing is guessed.
import type { Contact } from '../../rules/types';
import { planFor, ratePer1000, modalPremium, PLAN_NAME, type Sex } from '../../calc/cashValue';
import { optedOut } from '../../optout/optOut';
import { lookupCode } from '../../ail/dictionary';
import ail from '../ailIndex.json';
import { excludeOnly, type Rules } from '../decisions';
import {
  classifiedKind, impactDate, insuredBriefs, isAccidentHospital, isBankDraft, isPaidUp, monthlyOf, policiesFor,
  policyHistory, type PosPolicy,
} from '../policy';
import text from './text.json';

export type BriefId = 'term' | 'adb' | 'inflation' | 'paidup' | 'full';
export const BRIEF_NAME: Record<BriefId, string> = { term: 'Term', adb: 'ADB match', inflation: 'Inflation', paidup: 'Paid up', full: 'Full analysis' };

/** Proposed defaults. George can change them after trying the page. */
export const GUIDE = {
  briefOrder: ['term', 'adb', 'inflation', 'paidup'] as BriefId[],
  openingOrder: ['birthday', 'years', 'legacy', 'plain'] as const,
  birthdayDays: 60, yearStep: 5, inflationUnder: 30_000, nextMorningFrom: 120,
};
type Opening = (typeof GUIDE.openingOrder)[number];

export type Block = { h: number; t: string } | { p: string } | { list: string[] } | { table: string[][] };
const T = text as unknown as { greeting: string; openings: string[][]; call: string[][]; notes: string[][] } & Record<BriefId | 'adbLong' | 'everyCall' | 'everyObjections', Block[]>;

// ---- Plan codes ------------------------------------------------------------------------------------------------
/** Select Life, B2000 and WLR4FS wait for George, whatever the coverage totals do with them. */
const flagged = (code: string) => /^R?WLS\d?[MFU][NS]$/.test(code) || ail.hold.includes(code) || code === 'B2000' || code === 'WLR4FS';
/** Listed products that never pay a life or accidental death amount, so they don't hold a brief back. */
const NOT_LIFE = ['cancer', 'hospital', 'medicare_supplement', 'disability', 'dental'];
/** What a plan line may be used for here. 'check': no brief is picked from it. null: not life coverage, no effect. */
export function guideKind(plan: string, rules?: Rules): 'wl' | 'term' | 'adb' | 'other' | 'check' | null {
  const code = plan.trim().toUpperCase();
  if (flagged(code)) return 'check';
  const saved = rules?.get(code)?.kind;
  if (saved === 'exclude' || isAccidentHospital(code) || excludeOnly(code) || /TERM ILL|^(WP|GIO|PWR|ABR|AIR|CHR|SPR)$/.test(code)) return null;
  const kind = classifiedKind(code, rules), listed = lookupCode(code);
  if (!kind) return listed.match === 'exact' && NOT_LIFE.includes(listed.entry!.productType) ? null : 'check';
  if (kind === 'acc') return code.startsWith('ADB') || saved === 'adb' ? 'adb' : 'other';
  // Dispatch's general rule also counts numbered forms (WLR3FN) that AIL's list does not carry: those need George's word.
  return saved || ail.approved.includes(code) || code === 'STRC10FN' || (listed.match === 'exact' && listed.entry!.productType !== 'rider') ? kind : 'check';
}

// ---- Facts -----------------------------------------------------------------------------------------------------
const DAY = 86_400_000;
const addYears = (t: number, n: number) => { const d = new Date(t); return new Date(d.getFullYear() + n, d.getMonth(), d.getDate()).getTime(); };
/** Full calendar years between two dates: actual age, and full years active. */
export function fullYears(from: number, to: number) {
  const a = new Date(from), b = new Date(to), n = b.getFullYear() - a.getFullYear();
  return addYears(from, n) > new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() ? n - 1 : n;
}
/** Age when a line ends. Impact prints month and year (08/47), always ahead. */
export function ceaseAge(cease: string, dob: number | null): number | null {
  const m = cease.trim().match(/^(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m || dob == null || +m[1] < 1 || +m[1] > 12) return null;
  let y = +m[2]; if (m[2].length === 2) { y += 2000; if (y < new Date(dob).getFullYear()) y += 100; }
  const n = fullYears(dob, new Date(y, +m[1], 0).getTime());
  return n > 0 && n <= 121 ? n : null;
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const same = <X,>(xs: X[]) => (xs.length && xs.every(x => x === xs[0]) ? xs[0] : null);
export const cash = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
export const cents = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Payments are behind when Impact says so, or the policy was paid to a date before the day its page was read. */
export function behind(p: PosPolicy) {
  if (isPaidUp(p)) return false;
  const to = impactDate(p.fields.Paidto, p.importedAt || Date.now()), read = p.importedAt ? new Date(p.importedAt).setHours(0, 0, 0, 0) : null;
  return /back premium/i.test(p.fields.StatusCode ?? '') || (to != null && read != null && to < read);
}

export interface Person {
  name: string; first: string; sex: Sex | null; state: string;
  age: number | null; nextAge: number | null; birthdayIn: number | null; years: number | null;
  wl: number; term: number; adb: number; other: number;
  ceaseAge: number | null; draftDay: string | null; drafted: boolean; payment: number | null;
  /** plan codes to check first */ check: string[];
  /** a graded plan is on file */ graded: boolean; stillPaying: boolean; endsAt65: boolean; household: string[];
  /** why there is no script or brief */ stop: { why: 'optout' | 'policy' | 'minor'; say: string } | null;
  /** when the oldest page behind these facts was read */ readAt: number | null;
}

/** The facts for each insured person in a household, in the order the page lists them. */
export function guidePeople(c: Contact, now: number, rules?: Rules): Person[] {
  const all = insuredBriefs(c, now, rules);
  return all.map(b => {
    const mine = policiesFor(c.pos?.policies ?? [], b.name), live = policyHistory(mine, now).inForce;
    const dob = impactDate(b.dob, now), issued = live.map(p => impactDate(p.fields.IssueDate, now));
    const age = dob == null ? null : fullYears(dob, now);
    const next = dob == null || age == null ? null : addYears(dob, age + 1);
    const today = new Date(now).setHours(0, 0, 0, 0);
    const sum = { wl: 0, term: 0, adb: 0, other: 0 }, check = new Set<string>(), ends: (number | null)[] = [], whole: string[] = [];
    for (const p of live) for (const line of p.plans) {
      const code = line.plan.trim().toUpperCase(), k = guideKind(code, rules);
      if (k === 'check') check.add(code);
      else if (k) { sum[k] += line.coverage; if (k === 'adb') ends.push(ceaseAge(line.cease, dob)); if (k === 'wl') whole.push(code); }
    }
    const paying = live.filter(p => !isPaidUp(p)), draft = paying.filter(isBankDraft);
    const day = same(draft.map(p => (p.fields.DueDay ?? '').trim())), first = b.name.split(' ')[0];
    const late = live.some(behind);
    const stop: Person['stop'] = optedOut(c) ? { why: 'optout', say: `This ${all.length > 1 ? 'household' : 'client'} asked not to be called.` }
      : !live.length || late ? { why: 'policy', say: 'Sort out the policy first' }
      : age != null && age < 18 ? { why: 'minor', say: `${first} is ${age}. Talk with the owner of the policy.` } : null;
    return {
      name: b.name, first, sex: /^f/i.test(b.gender) ? 'F' : /^m/i.test(b.gender) ? 'M' : null, state: (mine[0]?.state || c.state || '').toUpperCase(),
      age, nextAge: age == null ? null : age + 1, birthdayIn: next == null ? null : Math.round((next - today) / DAY),
      years: issued.length && issued.every(t => t != null) ? fullYears(Math.min(...(issued as number[])), now) : null,
      ...sum, ceaseAge: same(ends), draftDay: day && /^\d{1,2}$/.test(day) && +day >= 1 && +day <= 31 ? ordinal(+day) : null, drafted: draft.length > 0 && draft.length === paying.length,
      payment: paying.length && paying.every(p => monthlyOf(p) > 0) ? paying.reduce((s, p) => s + monthlyOf(p), 0) : paying.length ? null : 0,
      check: [...check], graded: whole.some(x => x.startsWith('SRGWL')), stillPaying: paying.length > 0, endsAt65: whole.some(x => x.includes('LPU')),
      household: all.filter(x => x !== b && x.active > 0).map(x => x.name.split(' ')[0]), stop,
      readAt: live.length ? Math.min(...live.map(p => p.importedAt || now)) : null,
    };
  });
}

/** Accidental minus whole life for the same person: the amount a full match adds. Null when a line needs checking first. */
export const gapOf = (p: Person) => (!p.check.length && p.adb > p.wl ? p.adb - p.wl : null);

/** Every brief that fits, in order. A line that needs checking stops the ones that compare totals, since its amount is not known. */
export function briefsFor(p: Person): BriefId[] {
  if (p.stop) return [];
  const only = !p.check.length && p.wl > 0 && !p.term && !p.adb && !p.other;
  const fits: Record<BriefId, boolean> = {
    term: p.term > 0, adb: gapOf(p) != null, inflation: only && p.wl < GUIDE.inflationUnder,
    paidup: only && p.wl >= GUIDE.inflationUnder && p.stillPaying && !p.endsAt65, full: false,
  };
  return GUIDE.briefOrder.filter(x => fits[x]);
}

export interface Line { part: string; say: string; notes: string[] }
const bare = (s: string) => s.toLowerCase();
const NOTE_FOR: [RegExp, number][] = [
  [/our system shows you approved/, 0], [/you’re eligible to apply/, 1], [/never have to revisit this again/, 2], [/no matter (how or when|when or how)/, 3],
  [/interest it builds can make/, 4], [/401\(k\) with a death benefit/, 5], [/different date so it’s two/, 6],
  [/it’s called reduced paid-up|dropping the accidental|paying more to stop|can i stop paying now/, 7],
  [/graded plan/, 8], [/prices keep rising/, 9], [/no health questions/, 10],
];
/** The notes that must stay beside a line. */
export const notesFor = (say: string) => { const s = bare(say); return NOTE_FOR.filter(([re]) => re.test(s)).map(([, i]) => T.notes[i][1]); };
export const GRADED_NOTE = T.notes[8][1];
const line = (part: string, say: string): Line => ({ part, say, notes: notesFor(say) });

const fill = (s: string, v: Record<string, string | null>) => {
  let gone = false;
  const out = s.replace(/\{(\w+)\} years/g, (m, k) => (v[k] === '1' ? '1 year' : m)).replace(/\{(\w+)\}/g, (_, k) => { if (v[k] == null) gone = true; return v[k] ?? ''; });
  return gone ? null : out;
};
const vars = (p: Person, agent: string): Record<string, string | null> => ({
  name: p.first, agent: agent.trim() || null, years: p.years ? String(p.years) : null, age: p.age == null ? null : String(p.age), next_age: p.nextAge == null ? null : String(p.nextAge),
  whole_life: p.wl && !p.check.length ? cash(p.wl) : null, accidental: p.adb && !p.check.length ? cash(p.adb) : null,
  cease_age: p.ceaseAge == null ? null : String(p.ceaseAge), draft_day: p.draftDay,
});

/** The opening: the first that fits and has every fact it needs. */
export function openingFor(p: Person, agent: string): { id: Opening; label: string; say: string } | null {
  const v = vars(p, agent), gap = gapOf(p) != null, soon = p.birthdayIn != null && p.birthdayIn > 0 && p.birthdayIn <= GUIDE.birthdayDays;
  const row: Record<Opening, number[]> = {
    birthday: soon ? (gap ? [0, 1] : [1]) : [], years: p.years && p.years % GUIDE.yearStep === 0 ? [2] : [], legacy: gap ? [3] : [], plain: [4],
  };
  for (const id of GUIDE.openingOrder) for (const i of row[id]) { const say = fill(T.openings[i][1], v); if (say) return { id, label: T.openings[i][0], say }; }
  return null;
}

// ---- Prices ----------------------------------------------------------------------------------------------------
export interface Price { amount: number; plan: string; monthly: number; /** the next price break, when it costs the same or less */ better?: { amount: number; monthly: number }; nextAge?: number }
const BREAKS = [35_000, 60_000, 120_000];
const monthlyFor = (age: number, sex: Sex, tobacco: boolean, amount: number) => {
  const plan = planFor(age, amount); if ('why' in plan) return plan;
  const rate = ratePer1000(plan.plan, age, sex, tobacco);
  return rate == null ? { why: 'The rate book has no price at that age.' } : { plan: plan.plan, monthly: modalPremium(rate * amount / 1000, 'mbd') };
};
/** Monthly bank draft price from the 2025 rate book, without riders. */
export function priceFor(age: number, sex: Sex, tobacco: boolean, amount: number): Price | { why: string; graded?: boolean } {
  if (age < 18 || age > 80) return { why: 'The rate book prices adults from 18 to 80 here.' };
  if (age >= 60 && amount < 35_000) return { why: 'At 60 or older, under $35,000 is the senior graded plan only. Not priced here.', graded: true };
  const x = monthlyFor(age, sex, tobacco, amount); if ('why' in x) return x;
  const at = BREAKS.find(b => b > amount), up = at ? monthlyFor(age, sex, tobacco, at) : null, later = monthlyFor(age + 1, sex, tobacco, amount);
  return { amount, plan: PLAN_NAME[x.plan], monthly: x.monthly, ...(at && up && !('why' in up) && up.monthly <= x.monthly ? { better: { amount: at, monthly: up.monthly } } : {}),
    ...(age < 80 && !('why' in later) ? { nextAge: later.monthly } : {}) };
}

// ---- The script ------------------------------------------------------------------------------------------------
export interface ScriptState { /** the underwriting bot cleared this client */ cleared: boolean; /** price of the option they picked */ picked: { amount: number; monthly: number } | null; /** every option's price */ prices: number[] }
export interface Script { lines: Line[]; ask: string[] }

/** A brief's own steps, as script lines. */
const steps = (id: BriefId): string[][] => { const b = T[id].find(x => 'table' in x && x.table[0][0] === 'Step'); return b && 'table' in b ? b.table.slice(1) : []; };

export function scriptFor(p: Person, brief: BriefId, agent: string, st: ScriptState): Script {
  if (p.stop) return { lines: [], ask: [] };
  const v = vars(p, agent), ask: string[] = [], lines: Line[] = [], row = (part: string) => T.call.find(r => r[0] === part)![1];
  const put = (part: string, say: string | null, missing?: string) => { if (say) lines.push(line(part, say)); else if (missing) ask.push(missing); };
  const open = openingFor(p, agent);
  put('Hello', fill(T.greeting, v));
  put('Reason', open?.say ?? null, p.years === 0 ? 'The policy is under a year old. Give your own reason for the call.' : 'Ask when the policy started. The issue date isn’t on every policy.');
  if (p.age == null) ask.push('Ask for the date of birth. It isn’t on the record.');
  put('Pen and paper', row('Pen and paper')); put('What they know', row('What they know'));
  if (brief === 'adb') {
    const t = row('Temporary');
    put('Temporary', fill(p.ceaseAge == null ? t.replace(', and it expires at {cease_age}', '') : t, v), 'Check the accidental amount on the policy.');
    if (p.adb && p.ceaseAge == null) ask.push('Check the cease date on the accidental line, then tell them when it ends.');
    put('Permanent', fill(row('Permanent'), v), 'Check the whole life amount on the policy.');
    for (const x of ['401(k)', 'Paint the picture', 'What they miss']) put(x, row(x));
  } else for (const [part, say] of steps(brief)) put(part, personal(say, brief, p));
  if (brief !== 'term') {
    put('Health', row('Health'));
    if (st.cleared) put('After health', row('After health').replace(/^\[.*?\] /, '')); else ask.push('Run the underwriting bot after the health questions. The “approved” line shows once you mark them cleared.');
  }
  put('Options', row('Options')); put('Choose', row('Choose'));
  const gap = gapOf(p), full = brief === 'adb' && gap != null && !!st.picked && st.picked.amount >= gap;
  if (!st.picked) { if (brief === 'adb') put('They pick the full amount', row('They pick the full amount')); put('They pick a lower option', row('They pick a lower option')); }
  else put('They pick', row(full ? 'They pick the full amount' : 'They pick a lower option'));
  const total = st.picked && p.payment != null ? cents(p.payment + st.picked.monthly) : null;
  if (!p.drafted) ask.push('This client isn’t on bank draft for every policy. Ask how and when they want to pay.');
  else if (!p.draftDay) ask.push('Ask which day the payment comes out now.');
  else put('Payment date', fill(row('Payment date'), { ...v, new_total: total }), p.payment == null ? 'Ask what they pay now, so you can give the full monthly total.' : 'Pick an option above to get the payment line with the new total.');
  if (st.picked ? st.picked.monthly >= GUIDE.nextMorningFrom : st.prices.some(x => x >= GUIDE.nextMorningFrom)) put('Next-morning call', row('Next-morning call'));
  put('Family', row('Family'));
  for (const h of p.household) put('Household', fill(row('Household').replace(/^\[.*?\] /, ''), { household: h }));
  return { lines, ask };
}

// ---- The briefs ------------------------------------------------------------------------------------------------
/** The ADB and term briefs teach with example amounts. Beside a real client those would be read out, so the client's own
 *  figures take their place. Without them the example stays, and `example` says so. */
export function personal(s: string, brief: BriefId, p: Person): string {
  if (brief === 'term') return p.term ? s.replace('You have $100,000 of term', `You have ${cash(p.term)} of term`) : s;
  if (brief !== 'adb' || gapOf(p) == null || /^(Use when|Price breaks)/.test(s)) return s;
  const end = p.ceaseAge == null ? '___' : String(p.ceaseAge);
  const amounts: Record<string, string> = { '$120,000': cash(p.adb + p.wl), '$100,000': cash(p.adb), '$80,000': cash(p.adb - p.wl), '$20,000': cash(p.wl) };
  return s.replace(/\$(120|100|80|20),000/g, m => amounts[m]).replace(/(ends at|before|goes away at) 70\b/g, `$1 ${end}`);
}
export const showsExample = (brief: BriefId, p: Person) => (brief === 'adb' && gapOf(p) == null) || (brief === 'term' && !p.term);
export function briefText(id: BriefId | 'adbLong' | 'everyCall' | 'everyObjections', p: Person): Block[] {
  const as: BriefId | null = id === 'adbLong' ? 'adb' : id === 'everyCall' || id === 'everyObjections' ? null : id;
  const one = (s: string) => {
    if (as) return personal(s, as, p);
    return s.replace('You’re on the 3rd now', `You’re on the ${p.draftDay ?? '___'} now`);
  };
  return T[id].map(b => ('table' in b ? { table: b.table.map(r => r.map(one)) } : 'list' in b ? { list: b.list.map(one) } : 'p' in b ? { p: one(b.p) } : b));
}
