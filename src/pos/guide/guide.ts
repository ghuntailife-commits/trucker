// The POS call guide (George, 2026-12-29): which brief fits an insured person, which opening to use, and the phone script
// filled in from their policy. The words live in text.json, copied exactly from the "Dispatch handoff" tab George sent.
// Everything here is worked out from the policy page. A missing fact leaves its line out; nothing is guessed.
import type { Contact } from '../../rules/types';
import { planFor, ratePer1000, modalPremium, PLAN_NAME, type Sex } from '../../calc/cashValue';
import { numbersOn, optedOut } from '../../optout/optOut';
import { lookupCode } from '../../ail/dictionary';
import ail from '../ailIndex.json';
import { excludeOnly, type Rules } from '../decisions';
import {
  classifiedKind, coverageKind, draftedOf, impactDate, insuredBriefs, isAccidentHospital, isBankDraft, isPaidUp, isStopped, monthlyOf,
  policiesFor, policyHistory, type PosPolicy,
} from '../policy';
import text from './text.json';

export type BriefId = 'term' | 'adb' | 'inflation' | 'paidup' | 'full';
export const BRIEF_NAME: Record<BriefId, string> = { term: 'Term', adb: 'ADB match', inflation: 'Inflation', paidup: 'Paid up', full: 'Full analysis' };

/** Proposed defaults. George can change them after trying the page. */
export const GUIDE = {
  briefOrder: ['term', 'adb', 'inflation', 'paidup'] as BriefId[],
  openingOrder: ['birthday', 'years', 'legacy', 'plain'] as const,
  /** prices 20 years ahead, from the Inflation brief: about 77 percent more */ inflation20: 1.77,
  birthdayDays: 60, yearStep: 5, inflationUnder: 30_000, nextMorningFrom: 120,
};
type Opening = (typeof GUIDE.openingOrder)[number];

export type Block = { h: number; t: string } | { p: string } | { list: string[] } | { table: string[][] };
const T = text as unknown as { greeting: string; openings: string[][]; call: string[][]; notes: string[][] } & Record<BriefId | 'adbLong' | 'everyCall' | 'everyObjections', Block[]>;

// ---- Plan codes ------------------------------------------------------------------------------------------------
/** Select Life, B2000 and numbered whole life forms (WLR3FN, WLR4FS) wait for George, whatever the coverage totals or a saved
 *  classification do with them. A numbered form is released only by AIL's list or George's approval of that exact code. */
const flagged = (code: string) => /^R?WLS\d?[MFU][NS]$/.test(code) || ail.hold.includes(code) || code === 'B2000' || code === 'WLR4FS'
  || (/WL[A-Z]*\d/.test(code) && !ail.approved.includes(code) && lookupCode(code).match !== 'exact');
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
  // A saved rule can name an unknown code an ADB. It can't turn AD&D into one.
  if (kind === 'acc') return code.startsWith('ADB') || (saved === 'adb' && !coverageKind(code)) ? 'adb' : 'other';
  // Dispatch's general rule also counts numbered forms (WLR3FN) that AIL's list does not carry: those need George's word.
  return saved || ail.approved.includes(code) || code === 'STRC10FN' || (listed.match === 'exact' && listed.entry!.productType !== 'rider') ? kind : 'check';
}

/** What AIL's list says about a term plan: how often it renews, and the age or year its time to convert closes (the brief's own
 *  table). Page 3 or 3A of the policy controls. null: the list doesn't say, so nothing is promised. */
const CONVERT_BY: Record<string, number> = { 10: 63, 4: 68 };
export function termTerms(plan: string): { renews: number | null; byAge?: number; byYear?: number; converts: boolean } | null {
  const e = lookupCode(plan.trim().toUpperCase()), say = e.match === 'exact' ? e.entry?.agentDescription ?? '' : '';
  const renew = say.match(/^(\d+)-year renewable and convertible/);
  if (renew) return { renews: +renew[1], byAge: CONVERT_BY[renew[1]], converts: renew[1] in CONVERT_BY };
  if (/^20-year level term/.test(say)) return { renews: null, byYear: 18, converts: true };
  return /^Term life to age 65/.test(say) ? { renews: null, byAge: 63, converts: true } : null;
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
/** Whether a line that should be running still is. 'ended': its month is here or gone, so it may be over. 'odd': no date there, or
 *  one no accidental or term line would have. Both wait for someone to check the policy. */
export function ceaseState(cease: string, dob: number | null, now: number): 'none' | 'ended' | 'odd' | 'ahead' {
  const s = (cease ?? '').trim(), m = s.match(/^(\d{1,2})\/(\d{2}|\d{4})$/), today = new Date(now);
  if (!s) return 'none';
  if (!m || +m[1] < 1 || +m[1] > 12) return 'odd';
  const y = m[2].length === 2 ? 2000 + +m[2] : +m[2];
  if (y * 12 + +m[1] <= today.getFullYear() * 12 + today.getMonth() + 1) return 'ended';
  const age = ceaseAge(s, dob);
  return dob == null ? (y - today.getFullYear() > 85 ? 'odd' : 'ahead') : age == null || age > 100 ? 'odd' : 'ahead';
}
/** A real calendar date that a living person could be born on. */
function birthDate(raw: string, now: number): number | null {
  const t = impactDate(raw, now), m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})/);
  if (t == null || !m) return null;
  const d = new Date(t), n = fullYears(t, now);
  return d.getMonth() + 1 === +m[1] && d.getDate() === +m[2] && t <= now && n >= 0 && n <= 120 ? t : null;
}
/** What the record really says about age. Only a birth date gives an exact age. A printed age (Impact's banner, or the age a policy was
 *  issued at) is used to spot a minor or a disagreement, never as a price age. `minor`: something says under 18. */
function ageEvidence(policies: PosPolicy[], now: number) {
  const raw = [...new Set(policies.map(p => (p.dob ?? '').trim()).filter(Boolean))], dates = raw.map(x => birthDate(x, now));
  const known = [...new Set(dates.filter((t): t is number => t != null))], dob = known.length === 1 && !dates.includes(null) ? known[0] : null;
  const printed = policies.flatMap(p => {
    const n = /^\d{1,3}$/.test((p.age ?? '').trim()) ? +p.age : null; if (n == null || n > 120) return [];
    const since = p.importedAt ? Math.max(0, fullYears(p.importedAt, now)) : 0; return [{ shown: n, from: n + since, to: n + since + 1 }];
  });
  if (!known.length && !printed.length) for (const p of policies) {
    const n = p.plans[0]?.age?.trim(), at = impactDate(p.fields.IssueDate, now);
    if (n && /^\d{1,3}$/.test(n) && at != null && at <= now) { const a = +n + fullYears(at, now); printed.push({ shown: a, from: a, to: a + 1 }); }
  }
  const age = dob == null ? null : fullYears(dob, now), fits = age == null || printed.every(x => age >= x.from - 1 && age <= x.to);
  const young = [...known.map(t => fullYears(t, now)), ...(age != null && fits ? [] : printed.map(x => x.from))].filter(n => n < 18);
  const clash = !fits || known.length > 1 || (known.length > 0 && dates.includes(null));
  return { dob: clash ? null : dob, minor: young.length ? Math.min(...young) : null, clash: clash || (raw.length > 0 && !known.length) };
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
  ceaseAge: number | null; draftDay: string | null; drafted: boolean;
  /** what they pay a month, only when Impact shows a real monthly amount for every policy */ payment: number | null;
  /** the same total with annual or plan premiums filling in, when it can't be relied on. Never spoken. */ estimate: number | null;
  /** plan codes to check first */ check: string[]; /** other things on the record to settle first */ verify: string[];
  /** whole life on a graded plan that isn't paying in full yet. year: the policy year, when every graded policy is in the same one */ graded: { amount: number; year: number | null } | null;
  /** any whole life in force is a senior graded plan, whatever its year */ senior: boolean;
  /** a senior plan in its first three years that AIL's sources disagree on */ maybeGraded: boolean;
  /** term that can move to whole life as far as the record shows, and how often it renews when that's the same for all of it */ converts: number; renews: number | null;
  /** any of the term renews, or might */ mayRenew: boolean; waiver: boolean; stillPaying: boolean; endsAt65: boolean; household: string[];
  /** why there is no script or brief */ stop: { why: 'optout' | 'policy' | 'minor'; say: string } | null;
  /** every number is on Do Not Call. A number can be there for many reasons, so the script stays (George, 2026-12-29) */ blocked: string | null;
  /** when the oldest page behind these facts was read */ readAt: number | null;
}

/** A monthly amount Impact really shows for this policy: the bank draft, else Monthly Billing. An annual or plan premium divided by 12 is an
 *  estimate, and a credit isn't a charge, so both give 0. monthlyOf keeps its own fallbacks for the totals. */
const shownMonthly = (p: PosPolicy) => draftedOf(p) || draftedOf({ ...p, fields: { ...p.fields, FormCode: 'Bank Draft', SpecialBilling: p.fields.MonthlyBilling ?? '' } });

/** The facts for each insured person in a household, in the order the page lists them. */
export function guidePeople(c: Contact, now: number, rules?: Rules): Person[] {
  const all = insuredBriefs(c, now, rules), nums = numbersOn(c), blocked = nums.length > 0 && nums.every(n => isStopped(c, n));
  return all.map(b => {
    const mine = policiesFor(c.pos?.policies ?? [], b.name), live = policyHistory(mine, now).inForce, first = b.name.split(' ')[0];
    const { dob, minor, clash } = ageEvidence(mine, now), issued = live.map(p => impactDate(p.fields.IssueDate, now));
    const age = dob == null ? null : fullYears(dob, now);
    const next = dob == null || age == null ? null : addYears(dob, age + 1);
    const today = new Date(now).setHours(0, 0, 0, 0);
    const sum = { wl: 0, term: 0, adb: 0, other: 0 }, check = new Set<string>(), verify = new Set<string>(), ends: (number | null)[] = [], whole: string[] = [];
    const renews: (number | null)[] = [], slow: { amount: number; year: number | null }[] = [];
    let converts = 0, mayRenew = false, waiver = false, unsure = false;
    if (clash) verify.add(`The ages or birth dates on file for ${first} don’t agree or can’t be right. Ask for the date of birth.`);
    for (const p of live) for (const line of p.plans) {
      const code = line.plan.trim().toUpperCase(), k = guideKind(code, rules), at = impactDate(p.fields.IssueDate, now);
      const year = at == null || at > now ? null : fullYears(at, now) + 1;
      if (/^WP/.test(code)) waiver = true;
      if (k === 'check') { check.add(code); continue; }
      if (!k) continue;
      if (k === 'adb' || k === 'term') {
        // the accidental rider ends at 70, so at that age one without a date can't be assumed to run
        const seen = ceaseState(line.cease, dob, now), end = seen === 'none' && k === 'adb' && age != null && age >= 70 ? 'odd' : seen, what = k === 'adb' ? 'accidental' : 'term';
        if (end === 'ended' || end === 'odd') {
          verify.add(end === 'ended' ? `The ${what} line ${code} shows a cease date of ${line.cease.trim()}, so it may have ended. It isn’t counted here until you confirm it on the policy.`
            : `The cease date on the ${what} line ${code} (${line.cease.trim() || 'none shown'}) doesn’t look right. It isn’t counted here until you confirm it on the policy.`);
          continue;
        }
      }
      sum[k] += line.coverage;
      if (k === 'adb') ends.push(ceaseAge(line.cease, dob));
      if (k === 'wl') { whole.push(code); if (code.startsWith('SRGWL') && (year == null || year < 4)) slow.push({ amount: line.coverage, year }); if (code.startsWith('SRWLFN') && (year == null || year < 4)) unsure = true; }
      if (k === 'term') {
        const t = termTerms(code), late = !!t && ((t.byAge != null && age != null && age >= t.byAge) || (t.byYear != null && year != null && year > t.byYear));
        renews.push(t?.renews ?? null); if (!t || t.renews) mayRenew = true;
        if (t?.converts && !late) converts += line.coverage;
        else verify.add(late ? `The time to convert ${code} looks past. Page 3 or 3A of the policy controls. If it has passed, whole life is a new application with full health questions.`
          : `How ${code} renews and converts isn’t confirmed. Check page 3 or 3A of the policy.`);
      }
    }
    const paying = live.filter(p => !isPaidUp(p)), draft = paying.filter(isBankDraft);
    const day = same(draft.map(p => (p.fields.DueDay ?? '').trim()));
    const paid = paying.map(shownMonthly), known = paid.every(n => n > 0), about = paying.reduce((s, p) => s + monthlyOf(p), 0);
    const late = live.some(behind), years = issued.length && issued.every(t => t != null) ? fullYears(Math.min(...(issued as number[])), now) : null;
    const stop: Person['stop'] = optedOut(c) ? { why: 'optout', say: `This ${all.length > 1 ? 'household' : 'client'} asked not to be called.` }
      : !live.length || late ? { why: 'policy', say: 'Sort out the policy first' }
      : minor != null ? { why: 'minor', say: age != null ? `${first} is ${age}. Talk with the owner of the policy.` : `The record shows ${first} as ${minor}, without a birth date that settles it. Verify the age with the owner of the policy, and talk with the owner.` } : null;
    return {
      name: b.name, first, sex: /^f/i.test(b.gender) ? 'F' : /^m/i.test(b.gender) ? 'M' : null, state: (mine[0]?.state || c.state || '').toUpperCase(),
      age, nextAge: age == null ? null : age + 1, birthdayIn: next == null ? null : Math.round((next - today) / DAY),
      years: years != null && years >= 0 ? years : null,
      ...sum, ceaseAge: same(ends), draftDay: day && /^\d{1,2}$/.test(day) && +day >= 1 && +day <= 31 ? ordinal(+day) : null, drafted: draft.length > 0 && draft.length === paying.length,
      payment: known ? paid.reduce((s, n) => s + n, 0) : null, estimate: known || !about ? null : about,
      check: [...check], verify: [...verify], graded: slow.length ? { amount: slow.reduce((s, x) => s + x.amount, 0), year: same(slow.map(x => x.year)) } : null, senior: whole.some(x => x.startsWith('SRGWL')), maybeGraded: unsure,
      converts, renews: same(renews), mayRenew, waiver, stillPaying: paying.length > 0, endsAt65: whole.some(x => x.includes('LPU')),
      household: all.filter(x => x !== b && x.active > 0).map(x => x.name.split(' ')[0]), stop,
      blocked: blocked ? `${nums.length > 1 ? 'Every number on file is' : 'The only number on file is'} on Do Not Call and stays blocked in Dispatch.` : null,
      readAt: live.length ? Math.min(...live.map(p => p.importedAt || now)) : null,
    };
  });
}

/** Accidental minus whole life for the same person: the amount a full match adds. Null when a line needs checking first. */
export const gapOf = (p: Person) => (!p.check.length && p.adb > p.wl ? p.adb - p.wl : null);
/** How much of an amount moves from their term without health questions. The rest is new coverage and needs underwriting. */
export const conversionOf = (p: Person, amount: number) => { const moves = Math.min(amount, p.converts); return { moves, extra: amount - moves }; };

/** Every brief that fits, in order. A line that needs checking stops the ones that compare totals, since its amount is not known. */
export function briefsFor(p: Person): BriefId[] {
  if (p.stop) return [];
  // A client with a graded plan is there for final expenses, so inflation leads and the ADB match isn't offered (George, 2026-12-29).
  // The agent can still open any brief by hand.
  if (p.senior) return p.converts > 0 ? ['inflation', 'term'] : ['inflation'];
  const only = !p.check.length && !p.verify.length && p.wl > 0 && !p.term && !p.adb && !p.other;
  const fits: Record<BriefId, boolean> = {
    term: p.converts > 0, adb: gapOf(p) != null, inflation: only && p.wl < GUIDE.inflationUnder,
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
  const v = vars(p, agent), gap = gapOf(p) != null && !p.senior, soon = p.birthdayIn != null && p.birthdayIn > 0 && p.birthdayIn <= GUIDE.birthdayDays;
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
export interface ScriptState { /** the underwriting bot cleared this client */ cleared: boolean; /** price of the option they picked */ picked: { amount: number; monthly: number } | null; /** every option's price */ prices: number[]; /** what a funeral costs locally, typed by the agent */ funeral?: number | null }
export interface Script { lines: Line[]; ask: string[] }

/** A brief's own steps, as script lines. */
const steps = (id: BriefId, p?: Person, funeral?: number | null): string[][] => {
  if (id === 'inflation' && p?.senior) return finalExpense(p, funeral);
  const b = T[id].find(x => 'table' in x && x.table[0][0] === 'Step'); return b && 'table' in b ? b.table.slice(1) : [];
};

/** A funeral's price in 20 years, rounded the way the brief's own table is. */
export const funeralLater = (now: number) => Math.round(now * GUIDE.inflation20 / 100) * 100;
/** How far a graded client's whole life falls short of a local funeral in 20 years. By then a graded plan pays in full. Null until the
 *  agent enters the local price: no example amount ever stands in for it. */
export const shortBy = (p: Person, funeral?: number | null) => (p.senior && !p.check.length && funeral && funeralLater(funeral) > p.wl ? funeralLater(funeral) - p.wl : null);
/** Three amounts to start from: about all of the shortfall, 60 percent and 30 percent. The agent can type over them. */
export const offersFor = (p: Person, funeral?: number | null) => { const gap = shortBy(p, funeral); return gap == null || gap < 1000 ? [] : [1, .6, .3].map(x => Math.max(1000, Math.round(Math.floor(gap / 1000) * x) * 1000)); };
/** The inflation brief as George wants it run for a graded client: why they bought it, one look 20 years ahead, the gap, the family. */
function finalExpense(p: Person, funeral?: number | null): string[][] {
  const gap = shortBy(p, funeral), $ = (n: number | null | undefined) => (n ? cash(n) : '$___'), t = T.inflation.find(x => 'table' in x && x.table[0][0] === 'Step') as { table: string[][] };
  return [
    t.table.find(r => r[0] === 'Motive')!,
    ['Look ahead', `“A funeral that costs ${$(funeral)} today would be about ${$(funeral && funeralLater(funeral))} in 20 years, if prices keep rising the way they have.”`],
    ['Show the gap', `“You have ${$(p.check.length ? null : p.wl)} now, so your family would be about ${$(gap)} short.”`],
    ...(p.adb && !p.check.length ? [['Accidental', `“You also have ${cash(p.adb)} that only pays for an accident${p.ceaseAge == null ? '' : `, and it ends at ${p.ceaseAge}`}.”`]] : []),
    ['Bring it back to family', '“This way your kids get to grieve instead of figuring out who’s paying.”'],
  ];
}
/** New coverage that would itself be graded: say so before they choose. */
const BUILDS_UP = '“This one builds up. It pays 25 percent in the first year, 50 in the second, 75 in the third, and the full amount from the fourth year on.”';
/** AIL's own limits for a graded client (2025 rate book and underwriting guide). The agent weighs them: nothing is blocked by them. */
export const FINE_PRINT = [
  'AIL’s rules, for you to weigh.',
  'AIL doesn’t accept a new senior application when the client’s senior plan is at its maximum benefit. The top amount for senior graded is $34,999.',
  'At 60 or older, senior graded is the only whole life plan under $35,000. New graded coverage starts its own 25, 50 and 75 percent years. A current one in its first three years also pays only part today.',
  'New graded coverage is for ages 60 to 80 without tobacco and 60 to 75 with it, and 75 at most in Missouri and Nebraska. It isn’t sold in MA, MN, NH, NJ, NC, PA, WA or WV. Approval isn’t guaranteed.',
];

/** Steps that state something about this client's policy, left out until the record supports it. */
function needs(brief: BriefId, part: string, p: Person): boolean {
  const wl = !p.check.length && p.wl > 0;
  if (brief === 'term') return part === 'Show what it is' ? !p.term : part === 'The price, renewable only' ? p.renews == null : !p.converts;
  if (brief === 'inflation') return part === 'Show the gap' && !wl;
  return brief === 'paidup' && !(wl && p.stillPaying && !p.endsAt65);
}
/** The whole life line. While a graded plan is in its first three years it doesn't pay in full, so the schedule replaces "no matter how". */
function permanent(p: Person, say: string | null): string | null {
  if (say && p.maybeGraded) say = say.replace('It pays no matter how or when you pass away, as long as the policy is in force. ', '');
  if (!say || !p.graded) return say;
  const part = p.graded.amount < p.wl, year = p.graded.year == null ? '' : ` It’s in year ${p.graded.year} now.`;
  return say.replace('It pays no matter how or when you pass away, as long as the policy is in force.',
    `${part ? `${cash(p.graded.amount)} of it is` : 'It’s'} a graded plan, so ${part ? 'that part' : 'it'} pays 25 percent in year 1, 50 in year 2, 75 in year 3 and all of it from year 4, as long as the policy is in force.${year}`);
}
/** Only the benefits that are on file stay behind. */
const staysBehind = (accident: boolean, waiver: boolean) => {
  const say = steps('term').find(r => r[0] === 'What stays behind')![1];
  return accident && waiver ? say : !accident && !waiver ? null
    : say.replace('Your accidental benefit and your waiver don’t', `Your ${accident ? 'accidental benefit' : 'waiver'} doesn’t`).replace('want them on', 'want it on');
};

export function scriptFor(p: Person, brief: BriefId, agent: string, st: ScriptState): Script {
  if (p.stop) return { lines: [], ask: [] };
  const v = vars(p, agent), ask: string[] = [], lines: Line[] = [], row = (part: string) => T.call.find(r => r[0] === part)![1];
  const accident = p.adb > 0 || p.other > 0, sure = !p.check.length, gap = gapOf(p);
  const put = (part: string, say: string | null, missing?: string) => { if (say) lines.push(line(part, say)); else if (missing) ask.push(missing); };
  const open = openingFor(p, agent);
  if (p.check.length) ask.push(`Check what ${p.check.join(', ')} is before you give any coverage amount.`);
  ask.push(...p.verify);
  put('Hello', fill(T.greeting, v));
  put('Reason', open?.say ?? null, p.years === 0 ? 'The policy is under a year old. Give your own reason for the call.' : 'Ask when the policy started. The issue date isn’t on every policy.');
  if (p.age == null && !p.verify.some(x => x.includes('date of birth'))) ask.push('Ask for the date of birth. It isn’t on the record.');
  put('Pen and paper', row('Pen and paper')); put('What they know', row('What they know'));
  if (brief === 'adb') {
    if (gap == null) ask.push('The match isn’t confirmed: the record doesn’t show more accidental than whole life. Leave the full-match lines out.');
    let t = row('Temporary'); if (p.ceaseAge == null) t = t.replace(', and it expires at {cease_age}', ''); if (!p.wl) t = t.replace('You have a two part program. ', '');
    put('Temporary', fill(t, v), 'Check the accidental amount on the policy.');
    if (p.adb && p.ceaseAge == null) ask.push('Check the cease date on the accidental line, then tell them when it ends.');
    put('Permanent', permanent(p, fill(row('Permanent'), v)), 'Check the whole life amount on the policy.');
    if (p.graded) ask.push(`Check the schedule in the issued graded policy${p.graded.year == null ? ', and its issue date, then tell them which year it is in' : ' before you quote what it pays now'}.`);
    if (p.maybeGraded) ask.push('Check whether the senior plan is graded before you say what it pays now. AIL’s sources disagree on it.');
    for (const x of ['401(k)', 'Paint the picture', 'What they miss']) if (x !== '401(k)' || v.whole_life) put(x, row(x)); // that line describes the whole life they have
  } else for (const [part, say] of steps(brief, p, st.funeral)) if (!needs(brief, part, p) && !(p.senior && brief === 'inflation' && say.includes('$___'))) put(part, part === 'What stays behind' ? staysBehind(accident, p.waiver) : personal(say, brief, p));
  if (brief === 'term') {
    if (!p.term) ask.push(`No term is confirmed on ${p.first}’s policies. The term lines stay out of the script. You can still read the Term brief.`);
    else if (p.mayRenew && p.renews == null) ask.push('The term lines renew at different times, or it isn’t known when. Check the policy before you say how often it renews.');
    if (p.waiver) ask.push('If AIL is waiving their premiums for a disability, don’t lead them to convert. They would start paying again.');
    if (!p.converts) { put('Family', row('Family')); return { lines, ask }; } // nothing confirmed to move, so no options to offer
    if (p.converts < p.term) ask.push(`Only ${cash(p.converts)} of the ${cash(p.term)} looks convertible. Check page 3 or 3A for the rest.`);
  }
  if (brief === 'inflation' && p.senior) {
    if (!st.funeral) ask.push('Enter what a funeral costs locally to get the look ahead, the gap and three amounts.');
    else if (sure && shortBy(p, st.funeral) == null) ask.push('Their whole life already covers that funeral in 20 years. There is no gap to show.');
  }
  if ((brief === 'inflation' || brief === 'paidup') && !(sure && p.wl)) ask.push('Confirm the whole life amount before you talk about what they have or what they’d keep.');
  else if (brief === 'paidup' && !p.stillPaying) ask.push('This policy is already paid up. There is no payment to stop.');
  else if (brief === 'paidup' && p.endsAt65) ask.push('This plan is paid up at 65 and keeps its full amount. The lines about stopping payments stay out.');
  if (brief !== 'term') {
    put('Health', row('Health'));
    if (st.cleared) put('After health', row('After health').replace(/^\[.*?\] /, '')); else ask.push('The underwriting bot is optional. Consider it if their health has changed a lot. The “approved” line shows only if you ran it and it cleared them.');
  }
  put('Options', row('Options'));
  if (brief !== 'term' && p.senior && (p.age == null || p.age >= 60) && (!st.picked || st.picked.amount < 35_000)) put('If it’s graded', BUILDS_UP);
  put('Choose', row('Choose'));
  const extra = st.picked && brief === 'term' ? conversionOf(p, st.picked.amount).extra : 0;
  const full = brief === 'adb' && gap != null && !!st.picked && st.picked.amount >= gap;
  if (!st.picked) { if (gap != null && brief === 'adb') put('They pick the full amount', row('They pick the full amount')); put('They pick a lower option', row('They pick a lower option')); }
  else if (extra) ask.push(`${cash(extra)} of that is more than the term they can move. It needs the health questions, underwriting and its own price. Only ${cash(p.converts)} is a conversion.`);
  else put('They pick', row(full ? 'They pick the full amount' : 'They pick a lower option'));
  const total = st.picked && p.payment != null ? cents(p.payment + st.picked.monthly) : null;
  if (p.payment == null) ask.push(`Ask what they pay now${p.estimate == null ? '' : ', or check it in Impact'}. ${p.estimate == null ? 'It isn’t on the record.' : 'The record only gives an estimate.'} Then you can give the full monthly total.`);
  if (!p.drafted) ask.push('This client isn’t on bank draft for every policy. Ask how and when they want to pay.');
  else if (!p.draftDay) ask.push('Ask which day the payment comes out now.');
  else if (brief === 'term') ask.push('The part that moves comes off the old premium. Get the new total from AIL before you say one.');
  else if (p.payment != null) put('Payment date', fill(row('Payment date'), { ...v, new_total: total }), p.senior && !st.prices.length ? 'Senior graded prices aren’t in this guide. Get the price, then add what they pay now before you say a total.' : 'Pick an option above to get the payment line with the new total.');
  // a term conversion doesn't get the verification call, whatever it costs (George, 2026-12-29)
  if (brief !== 'term' && (st.picked ? st.picked.monthly >= GUIDE.nextMorningFrom : st.prices.some(x => x >= GUIDE.nextMorningFrom))) put('Next-morning call', row('Next-morning call'));
  put('Family', row('Family'));
  for (const h of p.household) put('Household', fill(row('Household').replace(/^\[.*?\] /, ''), { household: h }));
  return { lines, ask };
}

// ---- The briefs ------------------------------------------------------------------------------------------------
/** The ADB and term briefs teach with example amounts. Beside a real client those would be read out, so the client's own
 *  figures take their place. Without them the example stays, and `example` says so. */
export function personal(s: string, brief: BriefId, p: Person): string {
  if (brief === 'term') return !p.term ? s : s.replace('You have $100,000 of term', `You have ${cash(p.term)} of term`)
    .replace('It renews every 10 years at', `It renews every ${p.renews ?? '___'} years at`)
    .replace('it still ends at 65.”', `it still ends at ${p.renews === 10 ? '65' : p.renews === 4 ? '70' : '___'}.”`)
    .replace(p.converts < p.term ? /all or part of it to whole life with no health questions, up to the amount you have now/ : /$^/, `up to ${cash(p.converts)} of it to whole life with no health questions`);
  if (brief !== 'adb' || gapOf(p) == null || /^(Use when|Price breaks)/.test(s)) return s;
  const end = p.ceaseAge == null ? '___' : String(p.ceaseAge);
  const amounts: Record<string, string> = { '$120,000': cash(p.adb + p.wl), '$100,000': cash(p.adb), '$80,000': cash(p.adb - p.wl), '$20,000': cash(p.wl) };
  const slow = p.graded ? s.replace('your family would get $20,000.', 'your family would get up to $20,000. It’s a graded plan, so it pays less in the first three years.')
    .replace(/Whole life pays whenever you die, as long as you keep the policy in force\./, '$& Yours is a graded plan, so it pays less in the first three years.')
    .replace('“It lasts your whole life, and it pays no matter when or how you die.”', '“It lasts your whole life. Yours is a graded plan, so it pays less in the first three years.”') : s;
  const mix = p.term ? slow.replace(/(your family would get (?:up to )?\$20,000)\./, '$1 from your whole life, plus any term still in force.') : slow;
  return mix.replace(/\$(120|100|80|20),000/g, m => amounts[m]).replace(/(ends at|before|goes away at) 70\b/g, `$1 ${end}`);
}
export const showsExample = (brief: BriefId, p: Person) => (brief === 'adb' && gapOf(p) == null) || (brief === 'term' && !p.term);
/** `cleared`: the underwriting bot cleared this person. Until then the spoken approval line isn't shown anywhere. */
export function briefText(id: BriefId | 'adbLong' | 'everyCall' | 'everyObjections', p: Person, cleared = false, funeral?: number | null): Block[] {
  const as: BriefId | null = id === 'adbLong' ? 'adb' : id === 'everyCall' || id === 'everyObjections' ? null : id;
  const one = (s: string) => {
    if (as) return personal(s, as, p);
    if (!cleared && s.includes('our system shows you approved')) return `Go on to the options. The underwriting bot is optional: consider running it if their health has changed a lot. The approval line shows here only if it cleared ${p.first} and you marked that.`;
    if (gapOf(p) == null && s.startsWith('ADB match, full amount:')) return s.slice(s.indexOf('Any other whole life sale')); // the full-match close needs a confirmed match
    if (s.startsWith('Only when the new premium is $120 a month or more:')) return `${s} A term conversion doesn’t need this call.`;
    return s.replace('You’re on the 3rd now', `You’re on the ${p.draftDay ?? '___'} now`);
  };
  const mine = id === 'inflation' && p.senior ? T[id].map(b => ('table' in b && b.table[0][0] === 'Step' ? { table: [b.table[0], ...finalExpense(p, funeral), b.table.find(r => r[0] === 'Choose')!] } : b)) : T[id];
  return mine.map(b => ('table' in b ? { table: b.table.map(r => r.map(one)) } : 'list' in b ? { list: b.list.map(one) } : 'p' in b ? { p: one(b.p) } : b));
}
