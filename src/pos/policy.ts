// POS contacts (George, 2026-12-21): existing American Income Life policyholders, handed to the agent as full policy
// pages on Impact. The page is plain text, laid out in labelled blocks (insured, phones, billing grid, plan table).
// This reads that text, pasted or scraped, into a policy record, and turns it into a Dispatch contact on the "POS"
// list so the dialer can call them. Pure; tested in test/pos.test.ts.
import type { Contact } from '../rules/types';
import { digits10 } from '../contacts/phones';
import { parseState } from '../contacts/states';
import { zoneFor } from '../contacts/zones';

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
  /** Phone fields Impact marks "DO NOT CALL" (home, mobile). */
  dnc: ('home' | 'mobile')[];
  spouseName: string; spouseDob: string; spouseGender: string; language: string;
  /** The labelled billing and status grid, label → value, as shown (SpecialBilling, StatusCode, Paidto, Stage...). */
  fields: Record<string, string>;
  plans: PosPlan[];
  comments: string; requirements: string;
  /** Red notes at the bottom, e.g. "This household has additional policies routing to a different SGA office." */
  alerts: string[];
  /** When it was read into Dispatch. */
  importedAt: number;
}

/** A POS contact's policies, newest import first. Kept on the contact so the dialer has it on the call. */
export interface PosRecord { policies: PosPolicy[] }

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
const PLAN_ROW = /^\s*([A-Z0-9]{1,10})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+(\d{1,2}\/\d{2,4})\s+(\d{1,3})\s*$/;
const num = (s: string) => Number(s.replace(/,/g, '')) || 0;
const clean = (s: string) => s.replace(/[ \t]+/g, ' ').trim();
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Splits pasted text holding one or many policy pages into one chunk per policy. */
export function splitPolicies(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const starts: number[] = [];
  lines.forEach((ln, i) => { if (HEAD_RE.test(ln)) starts.push(i); });
  if (starts.length <= 1) {
    // no banner (or one): fall back to one chunk per PolicyNumber, cut at the line before the "Insured" block
    const pn = lines.map((ln, i) => (/(?<![A-Za-z])PolicyNumber(?![A-Za-z])/.test(ln) ? i : -1)).filter(i => i >= 0);
    if (pn.length <= 1) return text.trim() ? [text] : [];
    const cuts = [0, ...pn.slice(1).map(p => { for (let i = p; i > 0; i--) if (/^\s*Insured\b/.test(lines[i]) || /Owner\(s\)\s*:/.test(lines[i])) return Math.max(0, i - 1); return p; })];
    return cuts.map((c, k) => lines.slice(c, cuts[k + 1] ?? lines.length).join('\n')).filter(s => s.trim());
  }
  return starts.map((s, k) => lines.slice(k === 0 ? 0 : s, starts[k + 1] ?? lines.length).join('\n')).filter(s => s.trim());
}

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
    if (/\bPlan\b.*\bCoverage\b.*\bAnnPrem\b/.test(ln)) {
      inPlans = true;
      // the table may share its header line with grid labels on the left: keep what comes before "Plan"
      const before = ln.slice(0, ln.search(/\bPlan\b/));
      if (before.trim()) keep.push(before);
      continue;
    }
    // grid lines on the left often share a line with a plan row on the right
    const tail = ln.match(/^(.*?)\s{2,}([A-Z0-9]{1,10}\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+\d{1,2}\/\d{2,4}\s+\d{1,3})\s*$/);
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
  else if (insuredName) { name = insuredName; const w = insuredName.split(/\s+/); last = w[0] ?? ''; first = w.slice(1).join(' '); }
  if (!policyNumber && !name) return null;

  const phoneOf = (v: string | undefined) => { const d = digits10(v ?? ''); return d.length === 10 ? d : ''; };
  const dnc: PosPolicy['dnc'] = [];
  if (/do\s*not\s*call|\bDNC\b/i.test(vals.Home ?? '')) dnc.push('home');
  if (/do\s*not\s*call|\bDNC\b/i.test(vals.Mobile ?? '')) dnc.push('mobile');
  const addr = splitAddress(address);
  const gender = head?.[3] ? (head[3][0].toUpperCase() === 'F' ? 'Female' : 'Male') : vals.Gender === 'F' ? 'Female' : vals.Gender === 'M' ? 'Male' : vals.Gender ?? '';
  return {
    policyNumber, name, first: titleCase(first), last: titleCase(last),
    age: head?.[2] ?? (vals.Age ?? '').replace(/\D/g, ''), gender, dob: vals.Dob ?? '',
    owners: (vals['Owner(s)'] || (() => { const i = lines.findIndex(l => /Owner\(s\)\s*:/.test(l)); return i >= 0 ? clean(lines.slice(i + 1).find(l => l.trim()) ?? '') : ''; })()),
    owner: vals.Owner ?? '', payer: vals.Payer ?? '', beneficiary: vals.Beneficiary ?? '',
    address: clean(address), ...addr,
    home: phoneOf(vals.Home), mobile: phoneOf(vals.Mobile), email: (vals.Email ?? '').toLowerCase(), dnc,
    spouseName: vals['Spouse Name'] ?? '', spouseDob: vals['Spouse Dob'] ?? '', spouseGender: vals['Spouse Gender'] ?? '', language: vals.Language ?? '',
    fields, plans, comments: vals.Comments ?? '', requirements: vals.Requirements ?? '', alerts, importedAt: now,
  };
}

/** Reads pasted text with one or many policies. */
export function parsePolicies(text: string, now: number): PosPolicy[] {
  return splitPolicies(text).map(t => parsePolicy(t, now)).filter((p): p is PosPolicy => !!p);
}

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** One short line for lists: "XWLPF $17,810 · $15.85/mo · Active". */
export function policyLine(p: PosPolicy): string {
  const base = p.plans[0];
  return [base ? `${base.plan} ${money(base.coverage).replace(/\.00$/, '')}` : '', p.fields.MonthlyBilling ? `${money(num(p.fields.MonthlyBilling))}/mo` : '', p.fields.Stage || p.fields.StatusCode || '']
    .filter(Boolean).join(' · ');
}
export const totalCoverage = (r: PosRecord | undefined) => (r?.policies ?? []).reduce((s, p) => s + (p.plans.find(x => !/^(WP|ADB|ADD)$/i.test(x.plan))?.coverage ?? p.plans[0]?.coverage ?? 0), 0);

export interface PosImportLine {
  key: string; name: string; policyNumber: string;
  /** what will happen: new contact, policy added to someone here, policy refreshed */
  action: 'new' | 'add' | 'update' | 'skip';
  result: string;
  contact?: Contact;
  /** this line's contact is already in the import above (another policy for the same household) */
  joins?: string;
}

/** Who already holds each policy number and phone among the agent's POS contacts. */
function posIndex(contacts: Contact[]) {
  const byPolicy = new Map<string, Contact>(), byPhone = new Map<string, Contact>(), byName = new Map<string, Contact>();
  for (const c of contacts) {
    if (!isPos(c)) continue;
    for (const p of c.pos?.policies ?? []) {
      if (p.policyNumber) byPolicy.set(p.policyNumber, c);
      byName.set(`${p.name}|${p.zip}`.toUpperCase(), c);
    }
    for (const ph of [c.phone, c.backup]) { const d = digits10(ph); if (d.length === 10) byPhone.set(d, c); }
  }
  return { byPolicy, byPhone, byName };
}

const fmtDate = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
/** The note line an imported policy leaves on the contact. */
function importNote(p: PosPolicy, now: number) {
  const dnc = p.dnc.map(k => (k === 'home' ? 'Home' : 'Mobile')).join(' and ');
  return `${fmtDate(now)}: POS policy ${p.policyNumber || '(no number)'} from Impact${dnc ? ` · ${dnc}: DO NOT CALL on the policy` : ''}`;
}

/** A new POS contact from a policy. Main = Home, backup = Mobile, never a number the policy marks DO NOT CALL. */
export function contactFromPolicy(p: PosPolicy, id: string, seq: number, now: number): Contact {
  const nums = [p.dnc.includes('home') ? '' : p.home, p.dnc.includes('mobile') ? '' : p.mobile].filter(Boolean);
  const phone = nums[0] ?? '', backup = nums[1] && nums[1] !== nums[0] ? nums[1] : '';
  const st = parseState(p.state);
  const z = zoneFor({ city: p.city, state: st?.abbr ?? p.state, phone, backup }).zone || st?.zone || '';
  const [sf, ...sl] = p.spouseName.split(/[\s,]+/).filter(Boolean);
  return {
    id, list: POS_LIST, tag: '', dials: 0, first: p.first, last: p.last, phone, job: '', company: 'POS policyholder', city: titleCase(p.city), state: st?.abbr ?? p.state,
    backup, notes: importNote(p, now), lastDialed: null, status: '', callAt: null, linkedin: '', zone: z,
    newNumberMark: null, callbackTries: 0, noShowTries: 0, swapMemo: null, seq,
    ...(p.email ? { email: p.email } : {}),
    ...(sf && p.spouseName ? { spouse: { first: titleCase(p.spouseName.includes(',') ? sl.join(' ') : sf), last: titleCase(p.spouseName.includes(',') ? sf : sl.join(' ')), phone: '' } } : {}),
    pos: { policies: [p] },
  };
}

/**
 * Plans an import without changing anything (George's rule: preview before saving). A policy number already here
 * refreshes that policy on its contact (calls and notes stay). Another policy for someone already here (same phone, or
 * same name and zip) is added to that person. Everyone else becomes a new POS contact.
 */
export function planPosImport(policies: PosPolicy[], existing: Contact[], opts: { now: number; nextId: (i: number) => string }): PosImportLine[] {
  const idx = posIndex(existing);
  const seq0 = existing.filter(isPos).reduce((m, c) => Math.max(m, c.seq), 0);
  const made = new Map<string, Contact>();   // new contacts in this import, by phone / name key
  const changed = new Map<string, Contact>();
  const out: PosImportLine[] = [];
  let n = 0;
  for (const p of policies) {
    const key = p.policyNumber || `${p.name}|${p.zip}`;
    const name = `${p.first} ${p.last}`.trim() || p.name;
    if (!p.policyNumber) { out.push({ key, name, policyNumber: '', action: 'skip', result: 'Skipped - no policy number found in the text' }); continue; }
    if (out.some(x => x.policyNumber === p.policyNumber && x.action !== 'skip')) { out.push({ key, name, policyNumber: p.policyNumber, action: 'skip', result: 'Skipped - pasted twice' }); continue; }
    const phones = [p.home, p.mobile].filter(Boolean);
    const nameKey = `${p.name}|${p.zip}`.toUpperCase();
    const here = idx.byPolicy.get(p.policyNumber);
    if (here) {
      const base = changed.get(here.id) ?? here;
      const pols = (base.pos?.policies ?? []).map(x => (x.policyNumber === p.policyNumber ? p : x));
      const c = { ...base, pos: { policies: pols }, email: base.email || p.email || undefined };
      changed.set(here.id, c);
      out.push({ key, name, policyNumber: p.policyNumber, action: 'update', result: `Will refresh policy ${p.policyNumber} on ${here.first} ${here.last} (calls and notes stay)`, contact: c });
      continue;
    }
    const sameHere = phones.map(ph => idx.byPhone.get(ph)).find(Boolean) ?? idx.byName.get(nameKey);
    if (sameHere) {
      const base = changed.get(sameHere.id) ?? sameHere;
      const c = { ...base, pos: { policies: [p, ...(base.pos?.policies ?? [])] }, notes: base.notes ? `${base.notes} | ${importNote(p, opts.now)}` : importNote(p, opts.now) };
      changed.set(sameHere.id, c);
      out.push({ key, name, policyNumber: p.policyNumber, action: 'add', result: `Will add policy ${p.policyNumber} to ${sameHere.first} ${sameHere.last} (same household)`, contact: c });
      continue;
    }
    const twin = phones.map(ph => made.get(ph)).find(Boolean) ?? made.get(nameKey);
    if (twin) {
      twin.pos = { policies: [...(twin.pos?.policies ?? []), p] };
      twin.notes = `${twin.notes} | ${importNote(p, opts.now)}`;
      out.push({ key, name, policyNumber: p.policyNumber, action: 'add', result: `Will add policy ${p.policyNumber} to ${twin.first} ${twin.last} (same household, above)`, joins: twin.id });
      continue;
    }
    const c = contactFromPolicy(p, opts.nextId(n), seq0 + ++n, opts.now);
    for (const ph of phones) made.set(ph, c);
    made.set(nameKey, c);
    const dncNote = p.dnc.length ? ` · ${p.dnc.map(k => (k === 'home' ? 'Home' : 'Mobile')).join(' and ')} marked DO NOT CALL, left off` : '';
    out.push({ key, name, policyNumber: p.policyNumber, action: 'new', contact: c,
      result: c.phone ? `Will add as a new POS contact${dncNote}` : `Will add, but no number to call${dncNote} (goes to Needs Number)` });
  }
  // a contact changed by several lines: every line points at the final version
  for (const l of out) if (l.contact && changed.has(l.contact.id)) l.contact = changed.get(l.contact.id);
  return out;
}

/** The contacts an import plan adds and changes, ready for one Undo-able save. */
export function posImportChanges(plan: PosImportLine[]): { added: Contact[]; changed: Contact[] } {
  const added = new Map<string, Contact>(), changed = new Map<string, Contact>();
  for (const l of plan) {
    if (!l.contact) continue;
    if (l.action === 'new') added.set(l.contact.id, l.contact);
    else changed.set(l.contact.id, l.contact);
  }
  for (const id of added.keys()) changed.delete(id);
  return { added: [...added.values()], changed: [...changed.values()] };
}
