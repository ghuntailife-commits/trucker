// POS contacts (George, 2026-12-21): existing American Income Life policyholders, handed to the agent as full policy
// pages on Impact. The page is plain text, laid out in labelled blocks (insured, phones, billing grid, plan table).
// This reads that text, pasted or scraped, into a policy record, and turns it into a Dispatch contact on the "POS"
// list so the dialer can call them. Pure; tested in test/pos.test.ts.
import { OFF_DNC } from '../optout/mark';
import { numbersOn, optedOut, optOutNumbers } from '../optout/optOut';
import type { Contact } from '../rules/types';
import ail from './ailIndex.json';
import { digits10 } from '../contacts/phones';
import { parseState } from '../contacts/states';
import { zoneFor } from '../contacts/zones';
import { notesNewestFirst } from '../rules/notes';
import { tagKind } from '../rules/tags';
import type { LogEvent } from '../rules/types';

export const POS_LIST = 'POS';
export const isPos = (c: { list: string }) => c.list === POS_LIST;

/** One rider/plan line from the policy's plan table. */
export interface PosPlan { plan: string; coverage: number; annPrem: number; cease: string; age: string }

/** Everything read from one policy page. Fields not on the page stay ''. */
export interface PosPolicy {
  policyNumber: string;
  name: string;            // "REID, WENDY" as Impact shows it
  first: string; last: string;
  age: string; gender: string; dob: string;
  owners: string;          // Owner(s) in the banner
  owner: string; payer: string; beneficiary: string;
  address: string;         // the whole insured address line
  street: string; city: string; state: string; zip: string;
  home: string; mobile: string; email: string;
  /** Phone fields that hold words instead of a number, e.g. "DO NOT CALL" (George 2026-12-21: these are just numbers
   *  agents got wrong on the form; the agent fixes them in Dispatch). Home/mobile, with the words as written. */
  fix: { which: 'home' | 'mobile'; text: string }[];
  spouseName: string; spouseDob: string; spouseGender: string; language: string;
  /** The labelled billing and status grid, label → value, as shown (SpecialBilling, StatusCode, Paidto, Stage...). */
  fields: Record<string, string>;
  plans: PosPlan[];
  comments: string; requirements: string;
  /** Red notes at the bottom, e.g. "This household has additional policies routing to a different SGA office." */
  alerts: string[];
  /** When it was read into Dispatch. */
  importedAt: number;
  /** Listed under "Associated Household Policies" on this policy's page: same household. */
  assocOf?: string;
}

/** Phone fields to fix on a policy. Policies saved by the first POS version (12/21) have dnc: ['home'|'mobile'] instead. */
export const fixOf = (p: PosPolicy): PosPolicy['fix'] =>
  p.fix ?? ((p as unknown as { dnc?: ('home' | 'mobile')[] }).dnc ?? []).map(which => ({ which, text: 'DO NOT CALL' }));

/** What happened the last time this number was called. */
export type PosNumResult = 'noanswer' | 'vm' | 'wrong' | 'reached';
/** One phone number for one person in the household. num '' = needs a number (the form had words or nothing usable). */
export interface PosNumber { id: string; num: string; label: string; /** the form's words when there was no number, e.g. DO NOT CALL */ formText?: string;
  /** policy it came from; absent = added by the agent */ from?: string;
  /** the policy's own phone field (Home or Mobile), kept when the agent changes the label */ field?: string;
  tries?: number; last?: { at: number; result: PosNumResult };
  /** numbers this line held before, with their call history: corrected by the agent, or marked wrong on Impact */
  past?: { num: string; why: 'impact' | 'edited'; tries?: number; last?: { at: number; result: PosNumResult } }[] }
/** Someone named on the household's policies (insured, owner, payer, spouse, beneficiary), with their own numbers. */
/** aka = names Impact uses for someone the agent renamed, so the next import finds the same person. */
export interface PosPerson { relationship?: string; id: string; name: string; roles: string[]; numbers: PosNumber[]; aka?: string[] }
/** A POS household: its policies, newest import first, and everyone on them with their numbers (George, 2026-12-21).
 *  Kept on the contact so the dialer has it on the call. current = the number being dialed right now. */
export interface PosRecord { policies: PosPolicy[]; people?: PosPerson[]; current?: string; service?: PosService;
  /** numbers an import must not bring back: corrected, removed, or marked wrong on Impact. A form slot is slotKey(). */
  gone?: string[];
  /** numbers whose owner asked not to be called (a Do Not Call result). Kept to show, never dialed. Not Impact's
   *  DO NOT CALL, which only means the number on the form was wrong (George, 2026-12-22). */
  stop?: string[] }
/** The POS service call (George, 2026-12-21): what was reviewed, when, and the referrals collected. */
export interface PosService { done?: Record<string, number>; referrals?: PosReferral[] }
export interface PosReferral { name: string; relation: string; phone: string; at: number; contactId?: string }
export const SERVICE_ITEMS: [string, string][] = [
  ['benes', 'Beneficiaries reviewed'], ['numbers', 'Phone numbers confirmed'], ['address', 'Address and email confirmed'],
  ['benefits', 'No-cost benefits explained'], ['lapsed', 'Lapsed policies discussed'], ['needs', 'Asked about new coverage needs'],
];
export function setService(c: Contact, key: string, on: boolean, at: number): Contact {
  const sv = c.pos?.service ?? {}, done = { ...(sv.done ?? {}) };
  if (on) done[key] = at; else delete done[key];
  return { ...c, pos: { ...(c.pos ?? { policies: [] }), service: { ...sv, done } } };
}
export function addReferral(c: Contact, r: PosReferral): Contact {
  const sv = c.pos?.service ?? {};
  return { ...c, pos: { ...(c.pos ?? { policies: [] }), service: { ...sv, referrals: [...(sv.referrals ?? []), r] } } };
}

// The billing/status grid, in the order Impact shows it (left column, then right column).
export const GRID_LEFT = ['SpecialBilling', 'MonthlyBilling', 'QtrBilling', 'SemBilling', 'AnnualBilling', 'DafBalance', 'UlfBalance', 'DafBilled',
  'UlfBilled', 'LoanValue', 'ActivityDate', 'FormCode', 'BillingMode', 'DueDay'] as const;
export const GRID_RIGHT = ['PolicyNumber', 'StatusCode', 'AffiliationName', 'IssueDate', 'Paidto', 'AgentNumber', 'Susp', 'Entry', 'CompanyCode',
  'Stage', 'CWA', 'UW', 'AgentName', 'BillControlNumber'] as const;
const GRID = [...GRID_LEFT, ...GRID_RIGHT];
// Labels in the top block. "Owner(s)" is the banner; "Owner" the field.
const TOP = ['Owner(s)', 'Insured', 'Payer', 'Owner', 'Beneficiary', 'Spouse Dob', 'Spouse Gender', 'Spouse Name', 'Language',
  'Dob', 'Home', 'Age', 'Mobile', 'Gender', 'Email', 'Comments', 'Requirements'];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Longest first so "Spouse Dob" wins over "Dob" and "Owner(s)" over "Owner". Grid labels need no colon; top labels need one
// (so a street called "Home Ave" or the plan table's "Age" header isn't read as a label).
const LABELS = [...GRID.map(l => ({ l, colon: false })), ...TOP.map(l => ({ l, colon: true }))].sort((a, b) => b.l.length - a.l.length);
const LABEL_RE = new RegExp(LABELS.map(({ l, colon }) => `(?<![A-Za-z])${esc(l)}${colon ? '\\s*:' : '(?![A-Za-z])\\s*:?'}`).join('|'), 'g');
const labelOf = (m: string) => m.replace(/\s*:\s*$/, '').trim();

/** The banner line: "REID, WENDY  50  Female". */
const HEAD_RE = /^\s*([A-Z][A-Za-z'.\- ]*,\s*[A-Za-z][A-Za-z'.\- ]*?)\s+(\d{1,3})\s+(Male|Female|M|F)(?:\s{2,}Owner\(s\)\s*:.*)?\s*$/im;
const PLAN_ROW = /^\s*(AD&D|A70M-1YR|[A-Z0-9]{1,10}(?: [A-Z][A-Z0-9]{1,9})?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+(\d{1,2}\/\d{2,4})\s+(\d{1,3})\s*$/;
const num = (s: string) => Number(s.replace(/,/g, '')) || 0;
const clean = (s: string) => s.replace(/[ \t]+/g, ' ').trim();
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Splits pasted text holding one or many policy pages into one chunk per policy. A chunk starts at a banner line
 *  ("REID, WENDY  50  Female") or at an "Insured" block once the chunk before it has its PolicyNumber. Policies under
 *  Impact's "Associated Household Policies" heading are marked as part of the household above them. */
export function splitChunks(text: string): { text: string; assoc: boolean }[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: { text: string; assoc: boolean }[] = [];
  let cur: string[] = [], hasPN = false, assoc = false, inAssoc = false;
  const push = () => { if (cur.join('').trim()) out.push({ text: cur.join('\n'), assoc }); cur = []; hasPN = false; };
  for (const ln of lines) {
    if (/^\s*Associated Household Policies\s*$/i.test(ln)) { if (hasPN) push(); inAssoc = true; assoc = true; continue; }
    // a new policy page: its banner, or Impact's footer / inbox lines between pages
    if (/^\s*(AssignDate|Type\s+POS|Group\s+POS)\b|INBOX\s*$/i.test(ln)) { inAssoc = false; }
    if (HEAD_RE.test(ln)) { if (hasPN) push(); inAssoc = false; assoc = false; }
    else if (/^\s*Insured\b\s*(?::\s*)?(?:\s{2,}.*)?$/.test(ln) && hasPN) { push(); assoc = inAssoc; }
    if (/(?<![A-Za-z])PolicyNumber(?![A-Za-z])/.test(ln)) hasPN = true;
    cur.push(ln);
  }
  push();
  return out;
}
export const splitPolicies = (text: string): string[] => splitChunks(text).map(c => c.text);

const STREET_END = /^(ST|STREET|AVE|AVENUE|RD|ROAD|DR|DRIVE|LN|LANE|BLVD|CT|COURT|CIR|CIRCLE|WAY|PL|PLACE|TRL|TRAIL|PKWY|HWY|HIGHWAY|TER|LOOP|RUN|PIKE|ROW|SQ|XING|N|S|E|W|NE|NW|SE|SW|\d+[A-Z]?|APT|UNIT|LOT|STE|#\S*|BOX)$/;
/** "4653 US HIGHWAY 41 S JASPER FL 32052" → street, city, state, zip. The city is the words after the last street word. */
export function splitAddress(line: string): { street: string; city: string; state: string; zip: string } {
  const m = clean(line).match(/^(.*?)[,\s]+([A-Za-z]{2})[,\s]+(\d{5})(?:-\d{4})?$/);
  if (!m) return { street: clean(line), city: '', state: '', zip: '' };
  const words = m[1].replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  let cut = -1;
  // a unit/box word takes the next word along (APT 4, LOT 12, PO BOX 9)
  for (let i = 0; i < words.length - 1; i++) {
    const w = words[i].toUpperCase();
    if (STREET_END.test(w)) cut = i;
    if (/^(APT|UNIT|LOT|STE|BOX)$/.test(w)) { cut = i + 1; i++; }
  }
  if (cut < 0) cut = words.length - 2;
  return { street: words.slice(0, cut + 1).join(' '), city: words.slice(cut + 1).join(' '), state: m[2].toUpperCase(), zip: m[3] };
}

/** Reads one policy page. Returns null when there is no policy number and no name in it. */
export function parsePolicy(text: string, now: number): PosPolicy | null {
  const all = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const lines = all.split('\n');
  // the plan table comes out first so its "Age" column and numbers don't run into the labels
  const plans: PosPlan[] = [];
  const keep: string[] = [];
  let inPlans = false;
  for (const ln of lines) {
    if (/\bPlan\b.*\b(?:Coverage|Cov\.?)(?=\s).*\bAnnPrem\b/.test(ln)) {
      inPlans = true;
      // the table may share its header line with grid labels on the left: keep what comes before "Plan"
      const before = ln.slice(0, ln.search(/\bPlan\b/));
      if (before.trim()) keep.push(before);
      continue;
    }
    // grid lines on the left often share a line with a plan row on the right
    const tail = ln.match(/^(.*?)\s{2,}((?:AD&D|A70M-1YR|[A-Z0-9]{1,10})\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+\d{1,2}\/\d{2,4}\s+\d{1,3})\s*$/);
    const row = (tail ? tail[2] : ln).match(PLAN_ROW);
    if (row && (inPlans || tail)) {
      plans.push({ plan: row[1], coverage: num(row[2]), annPrem: num(row[3]), cease: row[4], age: row[5] });
      if (tail && tail[1].trim()) keep.push(tail[1]);
      continue;
    }
    if (inPlans && ln.trim() && !row) inPlans = /^\s*$/.test(ln);
    keep.push(ln);
  }
  const body = keep.join('\n');

  // banner
  const head = body.match(HEAD_RE);
  const alerts = lines.map(l => l.trim()).filter(l => /^This household\b|^Note:|additional policies/i.test(l));

  // labels and their values: a value runs to the next label or the end of its line
  const vals: Record<string, string> = {};
  const multi: Record<string, string[]> = {};
  for (const ln of body.split('\n')) {
    const ms = [...ln.matchAll(LABEL_RE)];
    ms.forEach((m, k) => {
      const end = (m.index ?? 0) + m[0].length, next = ms[k + 1]?.index ?? ln.length;
      const l = labelOf(m[0]), v = clean(ln.slice(end, next));
      (multi[l] ??= []).push(v);
      if (!(l in vals) || (!vals[l] && v)) vals[l] = v;
    });
  }
  // "Insured" heads a block: the next non-empty lines are the name and the address
  let insuredName = '', address = '';
  const ins = lines.findIndex(l => /^\s*Insured\s*:?\s*$/.test(l) || /^\s*Insured\s{2,}/.test(l) || /^\s*Insured\s*:?\s*(Payer\s*:)?\s*$/.test(l));
  if (ins >= 0) {
    const after = lines.slice(ins + 1).map(l => l.replace(LABEL_RE, '\u0000').split('\u0000')[0]).map(clean).filter(Boolean);
    insuredName = after[0] ?? '';
    address = after.find((l, i) => i > 0 && /\b[A-Za-z]{2}[,\s]+\d{5}(-\d{4})?\s*$/.test(l)) ?? after[1] ?? '';
  }
  if (!address) address = lines.map(clean).find(l => /^\d+\s.*\b[A-Z]{2}\s+\d{5}(-\d{4})?$/.test(l)) ?? '';

  const fields: Record<string, string> = {};
  for (const l of GRID) if (vals[l] != null) fields[l] = vals[l];
  const policyNumber = (fields.PolicyNumber ?? '').replace(/\s+/g, '');

  // name: banner "LAST, FIRST" first, else the Insured block "LAST FIRST"
  let last = '', first = '', name = '';
  if (head) { name = clean(head[1]); [last, first] = name.split(',').map(clean); }
  else if (insuredName) { const w = insuredName.split(/\s+/); last = w[0] ?? ''; first = w.slice(1).join(' '); name = first ? `${last}, ${first}` : last; }
  if (!policyNumber && !name) return null;

  const phoneOf = (v: string | undefined) => { const d = digits10(v ?? ''); return d.length === 10 ? d : ''; };
  const fix: PosPolicy['fix'] = [];
  for (const [which, v] of [['home', vals.Home], ['mobile', vals.Mobile]] as const) if (v && /[A-Za-z]/.test(v) && !phoneOf(v) && !/^\s*(not available|n\/?a|none|unknown)\s*$/i.test(v)) fix.push({ which, text: v });
  const addr = splitAddress(address);
  const gender = head?.[3] ? (head[3][0].toUpperCase() === 'F' ? 'Female' : 'Male') : vals.Gender === 'F' ? 'Female' : vals.Gender === 'M' ? 'Male' : vals.Gender ?? '';
  return {
    policyNumber, name, first: titleCase(first), last: titleCase(last),
    age: head?.[2] ?? (vals.Age ?? '').replace(/\D/g, ''), gender, dob: vals.Dob ?? '',
    owners: (vals['Owner(s)'] || (() => { const i = lines.findIndex(l => /Owner\(s\)\s*:/.test(l)); return i >= 0 ? clean(lines.slice(i + 1).find(l => l.trim()) ?? '') : ''; })()),
    owner: vals.Owner ?? '', payer: vals.Payer ?? '', beneficiary: vals.Beneficiary ?? '',
    address: clean(address), ...addr,
    home: phoneOf(vals.Home), mobile: phoneOf(vals.Mobile), email: (vals.Email ?? '').toLowerCase(), fix,
    spouseName: vals['Spouse Name'] ?? '', spouseDob: vals['Spouse Dob'] ?? '', spouseGender: vals['Spouse Gender'] ?? '', language: vals.Language ?? '',
    fields, plans, comments: vals.Comments ?? '', requirements: vals.Requirements ?? '', alerts, importedAt: now,
  };
}

/** Reads pasted text with one or many policies. Associated household policies remember the policy they came with. */
export function parsePolicies(text: string, now: number): PosPolicy[] {
  const out: PosPolicy[] = [];
  let main = '';
  for (const ch of splitChunks(text)) {
    const p = parsePolicy(ch.text, now);
    if (!p) continue;
    // Impact can list a policy twice (the issued record, then "Policy Pending data"): the first one is the live record
    if (p.policyNumber && out.some(o => o.policyNumber === p.policyNumber)) continue;
    if (ch.assoc && main) p.assocOf = main; else main = p.policyNumber;
    out.push(p);
  }
  return out;
}

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** One short line for lists: "XWLPF $17,810 · $15.85/mo · Active". */
export function policyLine(p: PosPolicy): string {
  const base = p.plans[0];
  return [base ? `${base.plan} ${money(base.coverage).replace(/\.00$/, '')}` : '', draftedOf(p) ? `${money(draftedOf(p))}/mo` : p.fields.MonthlyBilling ? `${money(num(p.fields.MonthlyBilling))}/mo` : '', p.fields.Stage || p.fields.StatusCode || '']
    .filter(Boolean).join(' · ');
}
export const totalCoverage = (r: PosRecord | undefined) => (r?.policies ?? []).reduce((s, p) => s + (p.plans.find(x => !/^(WP|ADB|ADD)$/i.test(x.plan))?.coverage ?? p.plans[0]?.coverage ?? 0), 0);

// ---- Households: people and their numbers ---------------------------------------------------------------------

/** "REID, WENDY", "REID WENDY" and "Wendy Reid" are the same person: the name's words, sorted. */
export const personKey = (name: string) => name.toUpperCase().replace(/[^A-Z ,]/g, '').split(/[\s,]+/).filter(Boolean).sort().join(' ');
/** "REID, WENDY" → "Wendy Reid"; "REID WENDY" (Impact's insured block) → "Wendy Reid" when it matches the banner order. */
export function displayName(name: string): string {
  const n = name.trim();
  if (n.includes(',')) { const [l, f] = n.split(',').map(x => x.trim()); return titleCase(`${f} ${l}`.trim()); }
  return titleCase(n);
}
/** "CARTER/TRISTAN REID 50%" → ["CARTER REID", "TRISTAN REID"]: shares and splits off, a shared last name carried over. */
export function splitNames(raw: string): string[] {
  const parts = raw.replace(/\d+(\.\d+)?\s*%/g, ' ').split(/\s*(?:\/|&|\bAND\b)\s*/i).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => /[A-Za-z]/.test(x));
  if (parts.length < 2) return parts;
  const lastWord = parts[parts.length - 1].includes(',') ? parts[parts.length - 1].split(',')[0].trim() : parts[parts.length - 1].split(' ').slice(-1)[0];
  return parts.map((x, i) => (i < parts.length - 1 && !/[\s,]/.test(x) ? `${x} ${lastWord}` : x));
}
const NICK: Record<string, string> = {
  BILL: 'WILLIAM', BILLY: 'WILLIAM', WILL: 'WILLIAM', LIAM: 'WILLIAM', BOB: 'ROBERT', BOBBY: 'ROBERT', ROB: 'ROBERT', ROBBIE: 'ROBERT',
  DICK: 'RICHARD', RICK: 'RICHARD', RICH: 'RICHARD', RICKY: 'RICHARD', JIM: 'JAMES', JIMMY: 'JAMES', JAMIE: 'JAMES', MIKE: 'MICHAEL',
  TOM: 'THOMAS', TOMMY: 'THOMAS', JOE: 'JOSEPH', JOEY: 'JOSEPH', TONY: 'ANTHONY', DAVE: 'DAVID', STEVE: 'STEVEN', STEPHEN: 'STEVEN',
  CHRIS: 'CHRISTOPHER', DAN: 'DANIEL', DANNY: 'DANIEL', MATT: 'MATTHEW', PAT: 'PATRICK', TED: 'EDWARD', ED: 'EDWARD', EDDIE: 'EDWARD',
  LIZ: 'ELIZABETH', BETH: 'ELIZABETH', BETTY: 'ELIZABETH', KATHY: 'KATHERINE', KATE: 'KATHERINE', KATIE: 'KATHERINE', CATHERINE: 'KATHERINE',
  SUE: 'SUSAN', SUSIE: 'SUSAN', PEGGY: 'MARGARET', MAGGIE: 'MARGARET', MEG: 'MARGARET', PEG: 'MARGARET', JENNY: 'JENNIFER', JEN: 'JENNIFER',
  BARB: 'BARBARA', DEB: 'DEBORAH', DEBBIE: 'DEBORAH', DEBRA: 'DEBORAH', PATTY: 'PATRICIA', TRISH: 'PATRICIA', CINDY: 'CYNTHIA', SANDY: 'SANDRA',
  CHUCK: 'CHARLES', CHARLIE: 'CHARLES', HANK: 'HENRY', LARRY: 'LAWRENCE', JERRY: 'GERALD', GREG: 'GREGORY', JEFF: 'JEFFREY', KEN: 'KENNETH',
  RON: 'RONALD', DON: 'DONALD', ALEX: 'ALEXANDER', ANDY: 'ANDREW', DREW: 'ANDREW', NICK: 'NICHOLAS', NICKY: 'NICHOLAS', SAM: 'SAMUEL', BEN: 'BENJAMIN',
};
const SUFFIX = /^(JR|SR|II|III|IV)$/;
/** Last name, first name and suffix, from "LAST, FIRST M" or "FIRST M LAST". */
function nameParts(name: string): { last: string; first: string; sfx: string } {
  const up = name.toUpperCase().replace(/[^A-Z ,'-]/g, ' ');
  let w: string[], last: string;
  if (up.includes(',')) { const [l, f] = up.split(','); last = l.trim(); w = f.trim().split(/\s+/).filter(Boolean); }
  else { w = up.trim().split(/\s+/).filter(Boolean); last = w.length > 1 ? w.pop()! : ''; }
  const sfx = w.filter(x => SUFFIX.test(x)).join(' ') || (SUFFIX.test(last) ? last : '');
  return { last: SUFFIX.test(last) ? (w.pop() ?? '') : last, first: w.find(x => !SUFFIX.test(x)) ?? '', sfx };
}
const firstKey = (f: string) => NICK[f] ?? f;
/** NICK and NICHOLAS VAVROCK on two policies are one person: same last name and the same first name or its short form.
 *  Jr and Sr stay apart. */
export function samePerson(a: string, b: string): boolean {
  if (personKey(a) === personKey(b)) return true;
  const x = nameParts(a), y = nameParts(b);
  if (!x.last || !y.last || x.last !== y.last || !x.first || !y.first || x.sfx !== y.sfx) return false;
  if (firstKey(x.first) === firstKey(y.first)) return true;
  const [s, l] = x.first.length <= y.first.length ? [x.first, y.first] : [y.first, x.first];
  return s.length >= 3 && l.startsWith(s);
}
/** One phone field on one policy, e.g. "7000001|Mobile". In PosRecord.gone it means the agent dealt with that field. */
const slotKey = (policyNumber: string | undefined, label: string) => `${policyNumber ?? ''}|${label}`;
const slotOf = (n: PosNumber) => slotKey(n.from, n.field ?? n.label);
const FIELDS = [['home', 'Home'], ['mobile', 'Mobile']] as const;
let pidSeq = 0;
const pid = (pre: string) => `${pre}${Date.now().toString(36)}${(pidSeq++).toString(36)}`;

/** Everyone on these policies, merged into the people already on the household (their numbers and call results stay). */
export function peopleFromPolicies(policies: PosPolicy[], existing: PosPerson[] = [], gone: string[] = []): PosPerson[] {
  const out = existing.map(p => ({ ...p, roles: [...p.roles], numbers: [...p.numbers] }));
  const find = (name: string) => out.find(p => personKey(p.name) === personKey(name))
    ?? out.find(p => p.aka?.some(x => samePerson(x, name))) ?? out.find(p => samePerson(p.name, name));
  let lastName = '';
  const add = (name0: string, role: string) => {
    if (!personKey(name0)) return null;
    // a beneficiary written with a first name only ("JAMIE") is someone in the house with that first name, else carries the insured's last name
    let name = name0;
    if (!/[\s,]/.test(name0.trim())) {
      const f = firstKey(name0.trim().toUpperCase());
      const hit = out.find(p => firstKey(nameParts(p.name).first) === f);
      if (hit) name = hit.name; else if (lastName) name = `${name0.trim()} ${lastName}`;
    }
    let p = find(name);
    if (!p) { p = { id: pid('pp'), name: displayName(name), roles: [], numbers: [] }; out.push(p); }
    if (!p.roles.includes(role)) p.roles.push(role);
    return p;
  };
  // insured first (they carry the numbers), then everyone else named on the policy
  for (const pol of policies) {
    const ins = add(pol.name || `${pol.first} ${pol.last}`, 'Insured');
    lastName = nameParts(pol.name || `${pol.first} ${pol.last}`).last;
    if (ins) {
      for (const [which, label] of FIELDS) {
        const num = pol[which], fx = fixOf(pol).find(f => f.which === which), key = slotKey(pol.policyNumber, label);
        const slot = out.flatMap(pp => pp.numbers).find(n => n.from && slotOf(n) === key);
        if (num) {
          if (gone.includes(num) || out.some(pp => pp.numbers.some(n => n.num === num))) continue;
          // the form has a real number again: it fills the line that was waiting for one
          if (slot && !slot.num) for (const pp of out) pp.numbers = pp.numbers.map(n => (n.id === slot.id ? { ...n, num, formText: undefined } : n));
          else ins.numbers.push({ id: pid('pn'), num, label, from: pol.policyNumber, field: label });
        } else if (fx && !slot && !gone.includes(key) && !ins.numbers.some(n => n.label === label && !n.num))
          ins.numbers.push({ id: pid('pn'), num: '', label, formText: fx.text, from: pol.policyNumber, field: label });
      }
    }
    for (const [raw, role] of [[recordedOwner(pol), 'Owner'], [pol.payer, 'Payer'], [pol.spouseName, 'Spouse'], [pol.beneficiary, 'Beneficiary']] as const)
      for (const nm0 of splitNames(raw)) {
        // Impact writes owner and payer "LAST FIRST" like the insured block; beneficiaries come "FIRST LAST"
        const w = nm0.split(/\s+/);
        const nm = (role === 'Owner' || role === 'Payer') && !nm0.includes(',') && w.length > 1 ? `${w[0]}, ${w.slice(1).join(' ')}` : nm0;
        if (!samePerson(nm, pol.name)) add(nm, role);
        else if (ins && !ins.roles.includes(role)) ins.roles.push(role);
      }
  }
  // people with numbers first, the insured before the rest
  return out.sort((a, b) => +!a.numbers.length - +!b.numbers.length || +!a.roles.includes('Insured') - +!b.roles.includes('Insured'));
}

export const peopleOf = (c: Contact): PosPerson[] => c.pos?.people ?? peopleFromPolicies(c.pos?.policies ?? []);
export const allNumbers = (c: Contact) => peopleOf(c).flatMap(p => p.numbers.map(n => ({ person: p, n })));
/** Someone at this number asked not to be called. */
export const isStopped = (c: Contact, num: string) => !!num && (optedOut(c) || !!c.pos?.stop?.includes(num));
/** Why this number can't be dialed from the household, or ''. A number marked wrong on Impact, or corrected or removed by
 *  the agent, stays blocked until the agent enters it on a person again. */
export function dialBlock(c: Contact, num: string): string {
  if (optedOut(c)) return 'is on Do Not Call. The household asked not to be called and the mark does not say which number, so none are dialed';
  if (isStopped(c, num)) return 'is on Do Not Call';
  const on = allNumbers(c).map(x => x.n);
  if (on.some(n => n.num === num)) return on.some(n => n.num === num && n.last?.result !== 'wrong') ? '' : 'is a wrong number';
  return c.pos?.gone?.includes(num) ? 'was taken off this household as wrong. Add it to a person first if it is right' : '';
}
/** Numbers worth calling, best first: never tried, then the longest since its last try. Wrong numbers, blanks and Do Not
 *  Call numbers are out. */
export function callable(c: Contact, except?: string) {
  return allNumbers(c).filter(x => x.n.num && x.n.last?.result !== 'wrong' && x.n.id !== except && !isStopped(c, x.n.num))
    .sort((a, b) => (a.n.last?.at ?? 0) - (b.n.last?.at ?? 0));
}
export const needsFixing = (c: Contact) => allNumbers(c).filter(x => !x.n.num).length;
/** The contact's main and backup numbers follow the household: the next two numbers to try (Today's Call and auto-dial use them). */
export function syncPhones(c: Contact, first?: string): Contact {
  // a household on Do Not Call keeps its numbers on screen; nothing dials them
  const list = optedOut(c) ? allNumbers(c).filter(x => x.n.num && x.n.last?.result !== 'wrong') : callable(c);
  if (first) { const i = list.findIndex(x => x.n.id === first); if (i > 0) list.unshift(...list.splice(i, 1)); }
  const nums = [...new Set(list.map(x => x.n.num))];
  return { ...c, phone: nums[0] ?? '', backup: nums[1] ?? '', status: nums.length ? '' : c.status };
}
const withPeople = (c: Contact, people: PosPerson[], extra: Partial<PosRecord> = {}): Contact => ({ ...c, pos: { ...(c.pos ?? { policies: [] }), people, ...extra } });

/** Records what happened on one number. */
export function markNumber(c: Contact, numId: string, result: PosNumResult, at: number): Contact {
  const people = peopleOf(c).map(p => ({ ...p, numbers: p.numbers.map(n => (n.id === numId ? { ...n, tries: (n.tries ?? 0) + 1, last: { at, result } } : n)) }));
  return syncPhones(withPeople(c, people, { current: undefined }));
}
/** About to call this number: it becomes the contact's main number and the one the next result is about. */
export const startNumber = (c: Contact, numId: string): Contact =>
  (allNumbers(c).some(x => x.n.id === numId) ? syncPhones(withPeople(c, peopleOf(c), { current: numId }), numId) : c);

/** What an import must leave alone after the agent changes or removes this number. */
const goneWith = (c: Contact, n: PosNumber | undefined, back = '') =>
  [...new Set([...(c.pos?.gone ?? []), ...(n ? [n.num || slotOf(n)] : [])])].filter(x => x !== back);
const pastOf = (n: PosNumber, why: 'impact' | 'edited') => ({ num: n.num, why, ...(n.tries ? { tries: n.tries } : {}), ...(n.last ? { last: n.last } : {}) });
/** Impact now says DO NOT CALL where this policy had a number: that number was wrong (George, 2026-12-22). It leaves the
 *  dialing rotation and its line asks for a new number, keeping its call history. A number the agent already corrected is
 *  left alone. `was` is the policy as it was before this import. */
function retireWrong(c: Contact, was: PosPolicy, p: PosPolicy): Contact {
  let people = peopleOf(c);
  const gone = new Set(c.pos?.gone ?? []);
  for (const [which, label] of FIELDS) {
    const old = was[which], fx = fixOf(p).find(f => f.which === which), key = slotKey(p.policyNumber, label);
    if (!old || !fx) continue;
    const all = people.flatMap(x => x.numbers), hits = all.filter(n => n.num === old);
    const other = which === 'home' ? p.mobile : p.home;
    if (old === other) {   // still good in this policy's other field: only this field needs a number
      people = people.map(x => ({ ...x, numbers: x.numbers.map(n => (n.num === old && slotOf(n) === key ? { ...n, field: which === 'home' ? 'Mobile' : 'Home' } : n)) }));
      continue;
    }
    gone.add(old);
    if (hits.length) {
      const keep = hits.find(n => slotOf(n) === key) ?? hits[0], drop = new Set(hits.filter(n => n !== keep).map(n => n.id));
      const from = keep.from ? {} : { from: p.policyNumber, field: label };
      const line: PosNumber = { ...keep, ...from, num: '', formText: fx.text, tries: undefined, last: undefined, past: [...hits.flatMap(n => n.past ?? []), ...hits.map(n => pastOf(n, 'impact'))] };
      people = people.map(x => ({ ...x, numbers: x.numbers.filter(n => !drop.has(n.id)).map(n => (n.id === keep.id ? line : n)) }));
      if (slotOf(line) !== key) gone.add(key);   // one line to fix, even when two policies carried the number
    } else if (all.some(n => n.past?.some(x => x.num === old))) gone.add(key);   // already corrected, or already waiting for a number
  }
  return withPeople(c, people, gone.size ? { gone: [...gone] } : {});
}
/** Edits from the household panel. */
export function setNumber(c: Contact, numId: string, ch: { num?: string; label?: string }): Contact {
  const was = allNumbers(c).find(x => x.n.id === numId)?.n, now = ch.num != null ? digits10(ch.num) : '';
  const extra = was && (ch.num != null ? now !== was.num : !was.num && ch.label != null) ? { gone: goneWith(c, was, now) } : {};
  const past = was?.num && ch.num != null && now !== was.num ? { past: [...(was.past ?? []), pastOf(was, 'edited')] } : {};
  const people = peopleOf(c).map(p => ({ ...p, numbers: p.numbers.map(n => (n.id === numId ? { ...n, ...past, ...(n.from ? { field: n.field ?? n.label } : {}), ...(ch.label != null ? { label: ch.label } : {}),
    ...(ch.num != null ? { num: digits10(ch.num).length === 10 ? digits10(ch.num) : '', formText: digits10(ch.num).length === 10 ? undefined : n.formText, last: undefined, tries: 0 } : {}) } : n)) }));
  return syncPhones(withPeople(c, people, extra));
}
export function addNumber(c: Contact, personId: string, num: string, label = 'Other'): Contact {
  const d = digits10(num);
  const people = peopleOf(c).map(p => (p.id === personId ? { ...p, numbers: [...p.numbers, { id: pid('pn'), num: d.length === 10 ? d : '', label }] } : p));
  return syncPhones(withPeople(c, people, c.pos?.gone ? { gone: goneWith(c, undefined, d) } : {}));
}
export function removeNumber(c: Contact, numId: string): Contact {
  return syncPhones(withPeople(c, peopleOf(c).map(p => ({ ...p, numbers: p.numbers.filter(n => n.id !== numId) })),
    { gone: goneWith(c, allNumbers(c).find(x => x.n.id === numId)?.n) }));
}
export function addPerson(c: Contact, name: string, role = 'Household'): Contact {
  return withPeople(c, [...peopleOf(c), { id: pid('pp'), name: name.trim(), roles: [role], numbers: [] }]);
}
export function renamePerson(c: Contact, personId: string, name: string): Contact {
  return withPeople(c, peopleOf(c).map(p => (p.id === personId && name.trim() && name.trim() !== p.name
    ? { ...p, name: name.trim(), aka: [...new Set([...(p.aka ?? []), p.name])] } : p)));
}

/** A dialer result key on a POS household is about one number (George, 2026-12-21): No answer and Voicemail mark that
 *  number tried, Bad number marks only that number wrong (the household stays while it has other numbers), anything
 *  else means someone was reached. The main/backup numbers then move on to the next number to try. */
export function posAfterPress(before: Contact, after: Contact, key: string, at: number): Contact {
  if (!isPos(before) || !before.pos) return after;
  const cur = before.pos.current ?? allNumbers(before).find(x => x.n.num && x.n.num === digits10(before.phone))?.n.id;
  const result: PosNumResult | null = key === 'noanswer' ? 'noanswer' : key === 'voicemail' ? 'vm' : key === 'bad' ? 'wrong'
    : ['callback', 'notint', 'appt', 'hungup', 'calledinto', 'dnc'].includes(key) ? 'reached' : null;
  if (!cur || !result) return after;
  let c = markNumber({ ...after, pos: { ...before.pos, ...after.pos, people: peopleOf(before) } }, cur, result, at);
  if (result === 'wrong' && c.phone) c = { ...c, tag: before.tag, status: '' };   // other numbers left: not a bad-number household
  return c;
}

// ---- Import -----------------------------------------------------------------------------------------------------

/** Who already holds each policy number, phone, name and address among the agent's POS households. Any of them can be on
 *  more than one household, so every one is kept. A number known to be wrong says nothing about who lives there. */
function posIndex(contacts: Contact[]) {
  const byKey = new Map<string, Set<string>>();
  const put = (k: string, id: string) => byKey.set(k, (byKey.get(k) ?? new Set()).add(id));
  const addPolicy = (p: PosPolicy, id: string, gone: string[] = []) => {
    if (p.policyNumber) put(`po:${p.policyNumber}`, id);
    for (const ph of [p.home, p.mobile]) if (ph && !gone.includes(ph)) put(`ph:${ph}`, id);
    if (addrKey(p)) put(`ad:${addrKey(p)}`, id);
    put(`nm:${personKey(p.name)}|${p.zip}`, id);
  };
  for (const c of contacts) {
    if (!isPos(c)) continue;
    const wrong = allNumbers(c).filter(x => x.n.last?.result === 'wrong').map(x => x.n.num);
    for (const p of c.pos?.policies ?? []) addPolicy(p, c.id, [...(c.pos?.gone ?? []), ...wrong]);
    for (const x of allNumbers(c)) if (x.n.num && !wrong.includes(x.n.num)) put(`ph:${x.n.num}`, c.id);
  }
  return { get: (k: string) => [...(byKey.get(k) ?? [])], addPolicy };
}
/** More than a shared phone or address: the same last name, or someone named on this policy is already in the household. */
function sameFamily(c: Contact, p: PosPolicy) {
  const last = nameParts(p.name).last, people = peopleOf(c);
  const named = [p.name, p.owner, p.payer, p.spouseName, p.beneficiary, ...(p.assocOf ? [] : [p.owners])].filter(Boolean)
    .flatMap(splitNames).map(ownerDisplay);
  return (!!last && (c.pos?.policies ?? []).some(q => nameParts(q.name).last === last))
    || named.some(n => /[\s,]/.test(n) && people.some(x => samePerson(x.name, n) || x.aka?.some(k => samePerson(k, n))));
}
/** Numbers on contacts who asked not to be called, on any of the agent's lists, leaving out the household being checked. */
function dncOwners(contacts: Contact[], more: string[] = []) {
  const asked = contacts.filter(optedOut).map(c => ({ id: c.id, nums: [...optOutNumbers([c], false)] }));
  return (self: string) => new Set([...asked.filter(x => x.id !== self).flatMap(x => x.nums), ...more.map(digits10)]);
}
/** Do Not Call results in the agent's history for contacts no longer on their lists (they went back to the library). */
export function dncFromLog(log: LogEvent[], contacts: Contact[]): string[] {
  const here = new Set(contacts.map(c => c.id));
  const off = new Map<string, number>();   // marks taken off again (src/optout/mark.ts)
  for (const e of log) if (e.kind === 'Note' && e.tag === OFF_DNC) off.set(e.contactId, Math.max(off.get(e.contactId) ?? 0, e.at));
  return [...new Set(log.filter(e => e.kind === 'Tag' && tagKind(e.tag) === 'dnc' && !here.has(e.contactId) && !((off.get(e.contactId) ?? -1) >= e.at)).map(e => digits10(e.phone)).filter(x => x.length === 10))];
}
/** Same street address and zip = same household. */
const addrKey = (p: PosPolicy) => (p.street && p.zip ? `${p.street.toUpperCase().replace(/\s+/g, ' ')}|${p.zip}` : '');

const fmtDate = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
const fixWords = (p: PosPolicy) => fixOf(p).map(f => (f.which === 'home' ? 'Home' : 'Mobile')).join(' and ');
/** The note line an imported policy leaves on the contact. */
function importNote(p: PosPolicy, now: number) {
  const fx = fixWords(p);
  return `${fmtDate(now)}: POS policy ${p.policyNumber || '(no number)'} from Impact${fx ? ` · ${fx} needs a number (not usable on the form)` : ''}`;
}

/** A new POS household from a policy. Its people carry the numbers; main/backup are the first two to try. */
export function contactFromPolicy(p: PosPolicy, id: string, seq: number, now: number, stopped: ReadonlySet<string> = new Set()): Contact {
  const st = parseState(p.state);
  const base: Contact = {
    id, list: POS_LIST, tag: '', dials: 0, first: p.first, last: p.last, phone: '', job: '', company: 'POS policyholder', city: titleCase(p.city), state: st?.abbr ?? p.state,
    backup: '', notes: importNote(p, now), lastDialed: null, status: '', callAt: null, linkedin: '', zone: '',
    newNumberMark: null, callbackTries: 0, noShowTries: 0, swapMemo: null, seq,
    ...(p.email ? { email: p.email } : {}),
    ...(p.spouseName ? (() => { const s = displayName(p.spouseName).split(' '); return { spouse: { first: s[0] ?? '', last: s.slice(1).join(' '), phone: '' } }; })() : {}),
    pos: { policies: [p], people: peopleFromPolicies([p]) },
  };
  const c = syncPhones(withStops(base, stopped));
  return { ...c, zone: zoneFor({ city: p.city, state: st?.abbr ?? p.state, phone: c.phone, backup: c.backup }).zone || st?.zone || '' };
}
/** Marks every number in the household whose owner asked not to be called. Marks already there stay. */
function withStops(c: Contact, stopped: ReadonlySet<string>): Contact {
  const nums = [...numbersOn(c), ...(c.pos?.policies ?? []).flatMap(p => [p.home, p.mobile])];
  const stop = [...new Set([...(c.pos?.stop ?? []), ...nums.filter(n => stopped.has(n))])];
  return stop.length ? { ...c, pos: { ...c.pos!, stop } } : c;
}
/** A number typed on the contact itself (the Contacts screen) joins the household, so an import doesn't drop it. */
function keepTyped(c: Contact): Contact {
  const known = new Set([...allNumbers(c).map(x => x.n.num), ...(c.pos?.gone ?? []), ...(c.pos?.stop ?? [])]);
  const typed = [...new Set([c.phone, c.backup].map(x => digits10(x ?? '')))].filter(x => x.length === 10 && !known.has(x));
  const people = peopleOf(c), who = people.find(p => p.roles.includes('Insured')) ?? people[0];
  if (!typed.length || !who) return c;
  return withPeople(c, people.map(p => (p === who ? { ...p, numbers: [...p.numbers, ...typed.map(num => ({ id: pid('pn'), num, label: 'Other' }))] } : p)));
}

export interface PosImportLine {
  key: string; name: string; policyNumber: string;
  /** what will happen: new household, policy added to a household here, policy refreshed; review = the agent has to pick */
  action: 'new' | 'add' | 'update' | 'review' | 'skip';
  result: string;
  contact?: Contact;
  /** where the policy goes: the household's id, or "new:<its first policy>". Same dest = same household, on every re-plan. */
  dest?: string;
  /** the households it could belong to, when it takes a person to say which */
  options?: { dest: string; label: string }[];
}
export const NEW_HOME = 'new', LEAVE_OUT = 'skip';

/**
 * Plans an import without changing anything (George's rule: preview before saving). A policy number already here
 * refreshes that policy (calls, notes, number results and the agent's corrections stay). A policy joins a household when
 * Impact lists it there, or when it shares a phone or address and also a last name or a named person, and only one
 * household fits. When several fit, it is held for review and nothing is guessed. A shared phone, a shared address, or the
 * same name and ZIP alone never join (George, 2026-12-22). Numbers whose owner asked not to be called are kept but never
 * dialed; Impact's DO NOT CALL only means that field needs a new number.
 * picks: what the agent chose for a held policy (policy number → a dest from its options, NEW_HOME or LEAVE_OUT).
 * dnc: more numbers on Do Not Call, from outside these contacts.
 */
export function planPosImport(policies: PosPolicy[], existing: Contact[], opts: { now: number; nextId: (i: number) => string;
  picks?: Record<string, string>; dnc?: string[] }): PosImportLine[] {
  const idx = posIndex(existing), stops = dncOwners(existing, opts.dnc);
  const seq0 = existing.filter(isPos).reduce((m, c) => Math.max(m, c.seq), 0);
  const work = new Map(existing.filter(isPos).map(c => [c.id, c]));      // latest version of every household
  const isNew = new Map<string, string>();   // new household id → its dest
  const held = new Set<string>();
  const out: (PosImportLine & { cid?: string })[] = [];
  let n = 0;
  const destOf = (c: Contact) => isNew.get(c.id) ?? c.id;
  // a phone counts only while the household still has it: this import may have just marked it wrong
  const has = (c: Contact, ph: string) => allNumbers(c).some(x => x.n.num === ph) || (!c.pos?.gone?.includes(ph) && (c.pos?.policies ?? []).some(p => p.home === ph || p.mobile === ph));
  const at = (k: string) => idx.get(k).map(id => work.get(id)!).filter(c => !k.startsWith('ph:') || has(c, k.slice(3)));
  const uniq = (cs: Contact[]) => [...new Map(cs.map(c => [c.id, c])).values()];
  const who = (c: Contact) => `${c.first} ${c.last}`.trim();
  const labelOf = (c: Contact) => { const p = c.pos?.policies[0]; return [who(c), p?.street, `policy ${(c.pos?.policies ?? []).map(q => q.policyNumber).slice(0, 3).join(', ')}`].filter(Boolean).join(' · '); };
  const join = (c0: Contact, p: PosPolicy) => {
    const c = keepTyped(c0), was = c.pos?.policies.find(x => x.policyNumber === p.policyNumber), ready = was ? retireWrong(c, was, p) : c;
    const policies = was ? c.pos!.policies.map(x => (x === was ? { ...p, assocOf: p.assocOf ?? was.assocOf } : x)) : [...(c.pos?.policies ?? []), p];
    const next: Contact = { ...ready, email: c.email || p.email || undefined, notes: was ? c.notes : `${c.notes ? c.notes + ' | ' : ''}${importNote(p, opts.now)}`,
      pos: { ...(ready.pos ?? { policies: [] }), policies, people: peopleFromPolicies([p], peopleOf(ready), ready.pos?.gone) } };
    return syncPhones(withStops(next, stops(c.id)));
  };
  /** Impact listed q with p: the same household when they also share an address, a phone or the insured. */
  const linked = (p: PosPolicy, q: PosPolicy) => (!!addrKey(q) && addrKey(q) === addrKey(p)) || personKey(q.name) === personKey(p.name)
    || [q.home, q.mobile].some(x => x && (x === p.home || x === p.mobile));

  // policies already here are refreshed first, so the order of the paste doesn't change where a new one goes
  const known = (p: PosPolicy) => !!p.policyNumber && idx.get(`po:${p.policyNumber}`).length > 0;
  const order = [...policies.filter(known), ...policies.filter(p => !known(p))];
  const spot = new Map(policies.map((p, i) => [p, i]));
  for (const p of order) {
    const key = p.policyNumber || `${p.name}|${p.zip}`;
    const name = `${p.first} ${p.last}`.trim() || p.name, line = { key, name, policyNumber: p.policyNumber };
    if (!p.policyNumber) { out.push({ ...line, action: 'skip', result: 'Skipped - no policy number found in the text' }); continue; }
    if (out.some(x => x.policyNumber === p.policyNumber)) { out.push({ ...line, action: 'skip', result: 'Skipped - pasted twice' }); continue; }
    const phones = [p.home, p.mobile].filter(Boolean), pick = opts.picks?.[p.policyNumber];
    const put = (c: Contact, action: 'new' | 'add' | 'update', text: string) => {
      const saved = c.pos?.policies.find(x => x.policyNumber === p.policyNumber) ?? p;
      const open = fixOf(saved).filter(f => { const l = f.which === 'home' ? 'Home' : 'Mobile'; return allNumbers(c).some(x => !x.n.num && (slotOf(x.n) === slotKey(p.policyNumber, l) || x.n.label === l)); }).map(f => (f.which === 'home' ? 'Home' : 'Mobile'));
      const fx = open.length ? ` · ${open.join(' and ')} number is wrong and needs a new one` : '';
      const off = optedOut(c) ? ' · this household is on Do Not Call. The mark does not say which number, so none will be dialed'
        : phones.some(x => isStopped(c, x)) ? ' · a number on Do Not Call will not be dialed' : '';
      work.set(c.id, c); idx.addPolicy(p, c.id, c.pos?.gone);
      out.push({ ...line, action, cid: c.id, dest: destOf(c), result: `${text}${fx}${off}` });
    };
    const start = (extra = '') => {
      const c = contactFromPolicy(p, opts.nextId(n), seq0 + ++n, opts.now, stops(''));
      isNew.set(c.id, `new:${p.policyNumber}`);
      put(c, 'new', `${c.phone ? 'Will add as a new POS household' : 'Will add, but no number to call yet'}${extra}`);
    };
    const add = (c: Contact) => put(join(c, p), isNew.has(c.id) ? 'new' : 'add', `Will add policy ${p.policyNumber} to the ${who(c)} household${isNew.has(c.id) ? ' (above)' : ''}`);
    const refresh = (c: Contact) => put(join(c, p), isNew.has(c.id) ? 'new' : 'update', `Will refresh policy ${p.policyNumber} on the ${c.last} household (calls and notes stay)`);
    /** More than one household fits: the agent picks. A pick counts only while it is still one of the choices. */
    const choose = (cs: Contact[], why: string, go: (c: Contact) => void, canStart: boolean) => {
      const options = [...cs.map(c => ({ dest: destOf(c), label: labelOf(c) })), ...(canStart ? [{ dest: NEW_HOME, label: 'A new household' }] : []), { dest: LEAVE_OUT, label: 'Leave this policy out' }];
      const to = cs.find(c => destOf(c) === pick);
      if (to) go(to);
      else if (pick === NEW_HOME && canStart) start();
      else {
        held.add(p.policyNumber);
        out.push({ ...line, action: pick === LEAVE_OUT ? 'skip' : 'review', result: pick === LEAVE_OUT ? 'Left out' : why });
      }
      out[out.length - 1].options = options;
    };

    const here = at(`po:${p.policyNumber}`);
    if (here.length === 1) { refresh(here[0]); continue; }
    if (here.length) { choose(here, `Needs review: policy ${p.policyNumber} is on ${here.length} households`, refresh, false); continue; }
    // Impact's own household list first, read both ways: the policy this one was listed under, or one listed under it
    const kin = uniq(policies.filter(q => q.policyNumber && (q.policyNumber === p.assocOf || q.assocOf === p.policyNumber)).flatMap(q => at(`po:${q.policyNumber}`)))
      .filter(c => (c.pos?.policies ?? []).some(q => linked(p, q)));
    if (kin.length === 1) { add(kin[0]); continue; }
    if (kin.length) { choose(kin, `Needs review: Impact lists it with policies on ${kin.length} households`, add, true); continue; }
    if (p.assocOf && held.has(p.assocOf)) {
      choose([], `Needs review: listed with policy ${p.assocOf}, which needs review first`, add, true); continue;
    }
    const shared = uniq([...phones.flatMap(ph => at(`ph:${ph}`)), ...(addrKey(p) ? at(`ad:${addrKey(p)}`) : [])]);
    const fits = shared.filter(c => sameFamily(c, p));
    // the insured is already in exactly one of them
    const theirs = fits.filter(c => peopleOf(c).some(x => [x.name, ...(x.aka ?? [])].some(k => personKey(k) === personKey(p.name))));
    const one = fits.length === 1 ? fits[0] : theirs.length === 1 ? theirs[0] : undefined;
    if (one) { add(one); continue; }
    if (fits.length) { choose(fits, `Needs review: ${fits.length} households match (${fits.map(who).join(', ')})`, add, true); continue; }
    const alike = at(`nm:${personKey(p.name)}|${p.zip}`)[0];
    start(shared[0] ? ` · shares a phone or address with ${who(shared[0])}, kept apart` : alike ? ` · same name and ZIP as ${who(alike)}, kept apart` : '');
  }
  // every line points at its household's final version
  const lines = out.map(({ cid, ...l }) => (cid ? { ...l, contact: work.get(cid) } : l));
  return order.map((p, i) => ({ l: lines[i], at: spot.get(p)! })).sort((a, b) => a.at - b.at).map(x => x.l);
}
/** Policies whose household is different in the second plan: another household, another grouping, or a new need for
 *  review. Wording is not compared. */
export function movedPolicies(before: PosImportLine[], after: PosImportLine[]): Set<string> {
  const sig = (ls: PosImportLine[]) => new Map(ls.filter(l => l.dest || l.options || l.action !== 'skip').map(l => [l.policyNumber, `${l.action}|${l.dest ?? ''}`]));
  const a = sig(before), b = sig(after);
  return new Set([...a.keys(), ...b.keys()].filter(k => a.get(k) !== b.get(k)));
}

/** The contacts an import plan adds and changes, ready for one Undo-able save. */
export function posImportChanges(plan: PosImportLine[]): { added: Contact[]; changed: Contact[] } {
  const added = new Map<string, Contact>(), changed = new Map<string, Contact>();
  for (const l of plan) {
    if (!l.contact) continue;
    if (l.dest?.startsWith('new:')) added.set(l.contact.id, l.contact);
    else if (!added.has(l.contact.id)) changed.set(l.contact.id, l.contact);
  }
  for (const id of added.keys()) changed.delete(id);
  return { added: [...added.values()], changed: [...changed.values()] };
}

// ---- Household facts for the inbox and the household page (George, 2026-12-21) ----------------------------------

const RIDER = /^(WP|ADB|ADD|GIO|TERM ILL|CHR|CR|SPR|AIR|PWR|ABR)$/i;
/** The policy's base plan (not a rider): "XWLPF 17,810". */
export const basePlan = (p: PosPolicy): PosPlan | undefined => p.plans.find(x => !RIDER.test(x.plan)) ?? p.plans[0];
export const riders = (p: PosPolicy) => p.plans.filter(x => x !== basePlan(p));
/** Impact dates are MM/DD/YY (sometimes MM/DD/YYYY): a two-digit year past this year is 19xx. */
export function impactDate(s: string | undefined, now = Date.now()): number | null {
  const m = (s ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/);
  if (!m) return null;
  let y = +m[3];
  if (m[3].length === 2) { const yy = new Date(now).getFullYear() % 100; y += y > yy + 1 ? 1900 : 2000; }
  const t = new Date(y, +m[1] - 1, +m[2]).getTime();
  return Number.isFinite(t) ? t : null;
}
const YEAR = 365.25 * 86400000;
export const yearsSince = (t: number | null, now: number) => (t == null ? null : Math.max(0, Math.floor((now - t) / YEAR)));
/** Withdrawn / not taken: the policy never went in force (Impact still files it under Stage "Lapsed"). */
export const isWithdrawn = (p: PosPolicy) => /withdrawn|not taken|incomplete/i.test(p.fields.StatusCode ?? '');
export const isLapsed = (p: PosPolicy) => !isWithdrawn(p) && /laps|declin|terminat|surrend/i.test(`${p.fields.Stage ?? ''} ${p.fields.StatusCode ?? ''}`);
export const isPending = (p: PosPolicy) => /pending|submitted/i.test(`${p.fields.Stage ?? ''} ${p.fields.StatusCode ?? ''}`);
export const policyStatus = (p: PosPolicy) => (isWithdrawn(p) ? 'Withdrawn' : isLapsed(p) ? (/declin/i.test(p.fields.StatusCode ?? '') ? 'Declined' : 'Lapsed') : isPending(p) ? 'Pending' : isPaidUp(p) ? 'Paid up' : p.fields.Stage || 'Active');
export function policiesFor(policies:PosPolicy[],name:string){
  return !name?policies:policies.filter(p=>samePerson(p.name||p.last+', '+p.first,name));
}
// Impact can store a declined application under the broad Lapsed stage.
// Use the same status as the policy detail and avoid aging the relationship from a decline.
export function policyHistory(policies:PosPolicy[],now:number){
  const declines:PosPolicy[]=[],inForce:PosPolicy[]=[];
  let lapsed=0,since:number|null=null;
  for(const p of policies){
    const status=policyStatus(p);
    if(status==='Declined'){declines.push(p);continue}
    if(status==='Withdrawn'||status==='Pending')continue;
    if(status==='Lapsed')lapsed++;
    else inForce.push(p);
    const date=impactDate(p.fields.IssueDate,now);
    if(date!=null&&(since==null||date<since))since=date;
  }
  return {declines,lapsed,since,inForce,oldestIssue:since,oldestYears:yearsSince(since,now)};
}

/** Life coverage is whole life plus term. Accidental benefits are conditional
 * and must remain separate. Use the same line classifications as insuredBriefs. */
export function lifeTotal(b:Pick<InsuredBrief,'wl'|'term'>){return b.wl+b.term}
import type {Rules} from './decisions';
export const lifeOnPolicy=(p:PosPolicy)=>classifiedLife(p);
function classifiedLife(p:PosPolicy,rules?:Rules){
  return p.plans.reduce((total,line)=>{
    const kind=classifiedKind(line.plan,rules);
    return kind==='wl'||kind==='term'?total+line.coverage:total;
  },0);
}
/** An amount that can really be drafted: plain dollars above zero. A credit (-12.50, 12.50-, ($12.50), 12.50 CR) or anything
 *  unreadable is 0, so it falls back like a blank and never shows as a charge. Checked before any sign is stripped. */
const drafted = (v: string | undefined) => { const m = /^\+?\s*\$?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)$/.exec((v ?? '').trim()); return m ? Number(m[1].replace(/,/g, '')) : 0; };
const money2 = (v: string | undefined) => { const n = parseFloat((v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
/** Paid up (reduced paid-up included): coverage stays in force and no premium is due. */
export const isPaidUp = (p: PosPolicy) => /paid[- ]?up/i.test(`${p.fields.StatusCode ?? ''} ${p.fields.Stage ?? ''}`);
/** Impact's Form Code: the premium is drafted from the client's bank account. */
export const isBankDraft = (p: PosPolicy) => /bank\s*draft/i.test(p.fields.FormCode ?? '');
/** What is drafted each month, or 0 when that isn't known or nothing is due. Everything else keeps Impact's Monthly Billing. */
export const draftedOf = (p: PosPolicy) => isBankDraft(p) && !isPaidUp(p) ? drafted(p.fields.SpecialBilling) : 0;
/** Monthly premium. A bank draft client pays Impact's Special Billing, not Monthly Billing (agency owner, 2026-12-29).
 *  Special Billing is printed as a monthly amount even when the draft is semi-annual. Never work it out from the annual
 *  amount: some policies carry a small charge on top. Blank, zero or a credit falls back to Monthly Billing.
 *  A paid-up policy owes nothing: old billing amounts and plan premiums stay on the policy as Impact shows them but never count. */
export const monthlyOf = (p: PosPolicy) => isPaidUp(p) ? 0
  : draftedOf(p) || money2(p.fields.MonthlyBilling) || money2(p.fields.AnnualBilling) / 12 || p.plans.reduce((s, x) => s + x.annPrem, 0) / 12;

export interface HouseFacts {
  age: string; owner: string; oldestIssue: number | null; oldestYears: number | null;
  coverage: number; monthly: number; active: number; lapsed: number; policies: number; place: string; lastNote: string;
}
/** What the POS inbox shows for a household: the insured's age, the oldest policy, owner, in-force coverage and premium. */
export function houseFacts(c: Contact, now: number,rules?:Rules): HouseFacts {
  const pols = c.pos?.policies ?? [];
  const main = pols.find(p => !p.assocOf) ?? pols[0];
  const live = pols.filter(p => !isLapsed(p) && !isPending(p) && !isWithdrawn(p));
  const issues = pols.filter(p => !isWithdrawn(p)).map(p => impactDate(p.fields.IssueDate, now)).filter((t): t is number => t != null);
  const oldest = issues.length ? Math.min(...issues) : null;
  const notes = notesNewestFirst(c.notes).filter(l => !/POS policy .* from Impact/.test(l));
  return {
    age: main?.age ?? '', owner: main ? ownerDisplay(recordedOwner(main)) : '',
    oldestIssue: oldest, oldestYears: yearsSince(oldest, now),
    coverage: live.reduce((s, p) => s + classifiedLife(p,rules), 0),
    monthly: live.reduce((s, p) => s + monthlyOf(p), 0),
    active: live.length, lapsed: pols.filter(isLapsed).length, policies: pols.length,
    place: [c.city || (main?.city ?? ''), c.state || (main?.state ?? '')].filter(Boolean).map((x, i) => (i === 0 ? x.toLowerCase().replace(/\b[a-z]/g, m => m.toUpperCase()) : x)).join(', '),
    lastNote: notes[0] ?? '',
  };
}


// Generated by scripts/ail-dictionary/pos-index.mjs from #41. Exact entries only.
// The result is informational until regenerated from an approved calculationKind.
const termCodes = new Set<string>(ail.term), seniorCodes = new Set<string>(ail.senior);
const heldCodes = new Set<string>(ail.hold), approvedCodes = new Set<string>(ail.approved), hospitalCodes = new Set<string>(ail.hospital);
/** AIL accident hospital plans (form A71000). The line's coverage is a daily hospital benefit, not a death benefit;
 *  the policy's AD&D line ($0.00, included in the premium) is what counts as accidental (agency owner, 2026-12-22). */
export const isAccidentHospital = (plan: string) => hospitalCodes.has(plan.toUpperCase().trim());
export function hospitalBenefits(policies: PosPolicy[]) {
  return policies.flatMap(p => p.plans.filter(line => isAccidentHospital(line.plan)).map(line => ({ plan: line.plan.trim().toUpperCase(), perDay: line.coverage })));
}
export function proposedCoverage(plan: string) {
  const p = plan.toUpperCase().trim();
  return termCodes.has(p) ? 'term' : seniorCodes.has(p) || ail.whole.includes(p) ? 'wl' : null;
}
export function planToVerify(plan: string) {
  if (approvedCodes.has(plan.trim().toUpperCase())) return plan;
  const proposed = proposedCoverage(plan);
  return proposed ? plan + (proposed === 'term' ? ' (term, pending approval)' : ' (whole life, pending approval)') : plan;
}

// Exact Impact codes only. No benefit multipliers or inferred face amounts.
const dismembermentCodes = new Set(['AD&D', 'A70000', 'A70M', 'A70M-1YR', 'A70MA', 'WA70M', 'A1000', 'AIM', 'HBB', 'HBBI', 'HBBF', 'KHBB']);
function accidentType(code: string) {
  if (dismembermentCodes.has(code)) return 'adAndD';
  if (code.startsWith('ADB')) return 'adb';
  if (code === 'ADD' || code === 'AD') return 'otherAccident';
  return null;
}
/** What kind of coverage a plan line is (George 12/21 9:38 PM: totals split whole life / term / accidental).
 *  TERM ILL (terminal illness), WP, GIO and similar riders carry no death benefit of their own. */
export function classifiedKind(plan:string,rules?:Rules):'wl'|'term'|'acc'|null {
  const fixed=coverageKind(plan);
  if(fixed)return fixed;
  const kind=rules?.get(plan.trim().toUpperCase())?.kind;
  return !kind||kind==='exclude'?null:kind==='wl'||kind==='term'?kind:'acc';
}
// Select Life stays in Review codes until the agency owner confirms it (2026-12-23). AIL lists WLSFN; Impact also
// prints numbered forms of it (WLS3FN), which the whole life rule below would otherwise count. B2000 waits the same way.
const selectLife = /^R?WLS\d?[MFU][NS]$/;
export function coverageKind(plan: string): 'wl' | 'term' | 'acc' | null {
  const p = plan.toUpperCase().trim();
  if (accidentType(p)) return 'acc';
  if (/TERM ILL|^(WP|GIO|PWR|ABR|AIR|CHR|SPR)$/.test(p)) return null;
  if (heldCodes.has(p) || selectLife.test(p)) return null;
  if (approvedCodes.has(p)) return proposedCoverage(p);
  if (p === 'STRC10FN') return 'term'; // 10-year renewable and convertible term (George, 2026-12-22)
  if (/TERM|^T\d|^(CTR|STR|RTR|TR|CR)$/.test(p)) return 'term';
  if (/^(?:WHOLE LIFE\b|[LNRX]?WL[A-Z0-9]*$)/.test(p)) return 'wl';
  return null;
}
export function unclassifiedPlans(policies: PosPolicy[],rules?:Rules) {
  return [...new Set(policies.flatMap(p => p.plans.map(line => line.plan.trim().toUpperCase()))
    .filter(code => !rules?.has(code) && !coverageKind(code) && !isAccidentHospital(code) && !/TERM ILL|^(WP|GIO|PWR|ABR|AIR|CHR|SPR)$/.test(code)))];
}
export function recordedOwner(p: PosPolicy) {
  const banner = !p.assocOf && !/^Insured\b/i.test(p.owners?.trim()) ? p.owners?.trim() : '';
  return p.owner?.trim() || banner || '';
}
const ownerName = (p: PosPolicy) => recordedOwner(p) || p.name || `${p.last}, ${p.first}`;
const payerName = (p: PosPolicy) => (p.payer?.trim() || '');
/** "VAVROCK JAMIE" (Impact's owner/payer order) → "Jamie Vavrock". */
export const ownerDisplay = (raw: string) => { const n = raw.trim(); if (!n) return ''; if (n.includes(',')) return displayName(n); const w = n.split(/\s+/); return w.length > 1 ? displayName(`${w[0]}, ${w.slice(1).join(' ')}`) : displayName(n); };

export interface InsuredBrief {
  name: string; age: string; dob: string; owners: string[]; payers: string[]; active: number; lapsed: number; pending: number;
  /** Declined applications, kept out of lapsed: a decline was never in force. */
  declined?: number;
  adAndD?: number; adb?: number; otherAccident?: number;
  wl: number; term: number; acc: number; monthly: number; since: number | null;
  gender: string; benes: string[]; spouse: string;
}
/** One brief per insured person: their in-force coverage split by kind, total premium, owners and payers. */
export function insuredBriefs(c: Contact, now: number,rules?:Rules): InsuredBrief[] {
  const out: (InsuredBrief & { key: string })[] = [];
  for (const p of c.pos?.policies ?? []) {
    const nm = p.name || `${p.last}, ${p.first}`;
    let b = out.find(x => samePerson(x.key, nm));
    if (!b) { b = { key: nm, name: displayName(nm), age: p.age, dob: p.dob, owners: [], payers: [], active: 0, lapsed: 0, declined: 0, pending: 0, wl: 0, term: 0, acc: 0, monthly: 0, since: null, gender: p.gender, benes: [], spouse: '' }; out.push(b); }
    for (const x of splitNames(p.beneficiary)) if (!b.benes.some(z => samePerson(z, x))) b.benes.push(x);
    if (p.spouseName && !b.spouse) b.spouse = p.spouseName;
    const t = impactDate(p.fields.IssueDate, now);
    if (t != null && !isWithdrawn(p) && (b.since == null || t < b.since)) b.since = t;
    if (isLapsed(p)) { if (policyStatus(p) === 'Declined') b.declined = (b.declined ?? 0) + 1; else b.lapsed++; continue; }
    if (isWithdrawn(p)) continue;
    if (isPending(p)) { b.pending++; continue; }
    b.active++;
    for (const x of p.plans) {
      const k = classifiedKind(x.plan,rules);
      if (k) b[k] += x.coverage;
      if (k === 'acc') {
        const code=x.plan.trim().toUpperCase(), picked=rules?.get(code)?.kind;
        const type=accidentType(code)??(picked==='adb'||picked==='adAndD'||picked==='otherAccident'?picked:null);
        if (type) b[type] = (b[type] ?? 0) + x.coverage;
      }
    }
    b.monthly += monthlyOf(p);
    for (const o of splitNames(recordedOwner(p)).map(ownerDisplay))
      if (o && !b.owners.some(z => samePerson(z, o))) b.owners.push(o);
    const y = ownerDisplay(payerName(p));
    if (y && !b.payers.some(z => samePerson(z, y))) b.payers.push(y);
  }
  return out.map(({ key: _k, ...b }) => b);
}
/** How many in-force policies each person owns and pays for (blank owner on Impact = the insured owns it). */
export function ownerPayerOf(c: Contact, name: string, mode: 'priority' | 'recorded' = 'priority'): { owner: number; payer: number } {
  let owner = 0, payer = 0;
  for (const p of c.pos?.policies ?? []) {
    if (isWithdrawn(p) || isLapsed(p) || isPending(p)) continue;
    // Recorded mode counts only an owner Impact names; call priority assumes the insured owns a policy with no owner
    if (splitNames(mode === 'priority' ? ownerName(p) : recordedOwner(p)).some(o => samePerson(ownerDisplay(o), name))) owner++;
    // Preserve owner fallback for call priority. Never label it as a recorded payer.
    const raw = payerName(p) || (mode==='priority' ? ownerName(p) : '');
    if (raw && samePerson(ownerDisplay(raw), name)) payer++;
  }
  return { owner, payer };
}

/** A best guess at how someone in the house is related to the main insured (George 12/21 9:45 PM: "if you can figure out
 *  their relationships"): ages, gender, last names, who owns/pays whose policy and who names whom as beneficiary. Shown as
 *  a guess; agents read the policy to be sure. */
export function relationGuess(main: InsuredBrief, o: InsuredBrief): string {
  const a = parseInt(main.age, 10), b = parseInt(o.age, 10);
  const female = /^f/i.test(o.gender), male = /^m/i.test(o.gender);
  // a beneficiary with the same first name but another last name is often a maiden name ("MARIAH WILLIS" for Mariah Jimenez)
  const named = (list: string[], who: string) => list.some(x => samePerson(x, who) || firstKey(nameParts(x.includes(' ') || x.includes(',') ? x : `${x} ${nameParts(who).last}`).first) === firstKey(nameParts(who).first));
  const linked = named(main.benes, o.name) || named(o.benes, main.name) || named(o.owners, main.name) || named(o.payers, main.name)
    || named(main.owners, o.name) || named(main.payers, o.name);
  const spouseField = (main.spouse && samePerson(main.spouse, o.name)) || (o.spouse && samePerson(o.spouse, main.name));
  if (spouseField) return female ? 'Wife' : male ? 'Husband' : 'Spouse';
  if (Number.isFinite(a) && Number.isFinite(b)) {
    const gap = a - b;
    if (gap >= 15 && (b < 26 || named(o.owners, main.name) || named(o.payers, main.name))) return female ? 'Daughter' : male ? 'Son' : 'Child';
    if (gap <= -15 && (named(main.owners, o.name) || named(main.payers, o.name) || a < 26)) return female ? 'Mother' : male ? 'Father' : 'Parent';
    if (Math.abs(gap) <= 15 && b >= 18 && linked && main.gender && o.gender && main.gender[0] !== o.gender[0]) return female ? 'Wife' : male ? 'Husband' : 'Spouse';
    if (gap >= 40) return 'Grandchild';
  }
  return linked ? 'Family' : '';
}

// Agent-entered relationship is independent of the roles printed on Impact.
export function assignHouseholdNumber(c:Contact,id:string,destination:string,relationship:string,newName=''):Contact {
  const people=peopleOf(c);
  const source=people.find(p=>p.numbers.some(n=>n.id===id && n.num));
  const line=source?.numbers.find(n=>n.id===id);
  if(!source || !line) return c;
  if(!destination && (!personKey(newName) || people.some(p=>samePerson(p.name,newName)))) return c;
  const target=destination ? people.find(p=>p.id===destination) : {id:pid('pp'),name:newName.trim(),roles:['Household'],numbers:[]};
  if(!target || target.numbers.some(n=>n.num===line.num && n.id!==id))return c;
  const updated=(destination?people:[...people,target]).map(p=>{
    if(p.id===target.id)return {...p,relationship:relationship.trim()||undefined,numbers:p===source?p.numbers:[...p.numbers,line]};
    return p===source?{...p,numbers:p.numbers.filter(n=>n.id!==id)}:p;
  });
  return withPeople(c,updated);
}
