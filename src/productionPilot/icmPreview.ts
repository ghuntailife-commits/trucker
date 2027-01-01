// The private browser may show these statements next to Dispatch. They never
// enter the Production document, the history, a task or an API request.
import { z } from 'zod';
import { isDay, isMonth, MAX_CENTS } from './basics';
import { liveCredits } from './icm';
import { statusOf, type Pilot } from './view';

const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/);
const payee = identifier.min(2);
const word = z.string().trim().min(1).max(40);
const amount = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const date = z.string().refine(isDay);
const monthName = z.enum(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
// A reporting week can cross New Year. Its label remains verbatim and never
// assigns a production month or an accounting date.
const period = z.string().max(48).refine(s => {
  const m = /^(20\d\d), Week (0?[1-9]|[1-4]\d|5[0-3]), ([a-z]{3}) (\d{1,2})$/i.exec(s);
  if (!m) return false;
  const month = monthName.options.findIndex(x => x.slice(0, 3).toLowerCase() === m[3].toLowerCase()) + 1;
  return month > 0 && isDay(m[1] + '-' + String(month).padStart(2, '0') + '-' + m[4].padStart(2, '0'));
});
const common = { type: word, line: word, trailer: z.string().max(80), alp: amount };
const advance = z.strictObject({
  ...common, section: z.enum(['Submit', 'Adjustment', 'Returned Initial Premium', 'Decline Counter', 'Decline Counter Offer', 'Lost Business']),
  run: date, plan: z.string().max(40).optional(), impact: amount,
});
const submit = z.strictObject({
  ...common, section: z.enum(['Immediate Release', 'Released from Hold Queue', 'Business in Hold Queue']),
  run: z.union([date, z.literal('')]), submitted: date,
});
const personal = { policy: identifier, writer: identifier, person: z.string().trim().min(1).max(80).regex(/^[^\d@\x00-\x1f\x7f]+$/), own: z.literal(true) };
const weekly = { kind: z.literal('weeklyPreview'), payee, period };
const weeklyReports = z.discriminatedUnion('source', [
  z.strictObject({ ...weekly, source: z.literal('advance'), rows: z.array(z.strictObject({ ...personal, events: z.array(advance).min(1) })).max(500) }),
  z.strictObject({ ...weekly, source: z.literal('submit'), rows: z.array(z.strictObject({ ...personal, events: z.array(submit).min(1) })).max(500) }),
]).refine(x => new Set(x.rows.map(r => r.policy.toUpperCase())).size === x.rows.length);
const bps = z.number().int().min(-100_000).max(100_000);
const wgb = z.strictObject({
  kind: z.literal('wgbPreview'), payee, period, month: monthName, net: amount, benchmark: amount, eligible: amount, weekly: amount,
  qualityType: z.enum(['NTG', 'Retention']), qualityBps: bps, adjustmentBps: bps, paid: amount,
});
export type WeeklyPreview = z.infer<typeof weeklyReports>;
type PolicyRows = WeeklyPreview['rows'][number];
type Event = PolicyRows['events'][number];
export type WgbPreview = z.infer<typeof wgb>;
export type IcmSnapshots = Partial<Record<'submit' | 'advance', WeeklyPreview>> & { wgb?: WgbPreview; history?: WeeklyPreview[] };

// Session only. Revisiting an archive week replaces that report. Keep the
// statement year and week together across the December / January boundary.
function statement(r: WeeklyPreview) {
  const [, year, week] = /^(20\d\d), Week (\d{1,2}),/i.exec(r.period)!;
  return Number(year) * 100 + Number(week);
}

export function rememberReview(data: IcmSnapshots, item: WeeklyPreview | WgbPreview): IcmSnapshots {
  const previous = data.wgb ?? data.advance ?? data.submit;
  if (previous && previous.payee !== item.payee) data = {};
  if (item.kind === 'wgbPreview') return { ...data, wgb: item };
  const all = (data.history ?? []).filter(r => r.payee === item.payee &&
    (r.source !== item.source || statement(r) !== statement(item)));
  const history = [...all.filter(r => r.source !== item.source), ...all.filter(r => r.source === item.source).slice(-5), item];
  return { ...data, [item.source]: item, history };
}

export function reviewedPolicies(data: IcmSnapshots) {
  type Visit = { period: string; source: WeeklyPreview['source']; events: Event[] };
  type Trail = { policy: string; writer: string; person: string; visits: Visit[] };
  const found = new Map<string, { identity: string; trail: Trail } | null>();
  const ordered = [...(data.history ?? [data.submit, data.advance].filter((r): r is WeeklyPreview => !!r))].sort((a, b) => statement(a) - statement(b) ||
    (a.source === b.source ? 0 : a.source === 'submit' ? -1 : 1));
  for (const report of ordered) for (const row of report.rows) {
    const id = row.policy.toUpperCase();
    const identity = JSON.stringify([report.payee, row.writer, key(row.person).replace(/\s*,\s*/g, ',')]);
    if (!found.has(id)) found.set(id, { identity, trail: { policy: row.policy, writer: row.writer, person: row.person, visits: [] } });
    const item = found.get(id);
    if (!item || item.identity !== identity) { found.set(id, null); continue; }
    item.trail.visits.push({ period: report.period, source: report.source, events: row.events });
  }
  return {
    trails: [...found.values()].flatMap(x => x ? [x.trail] : []),
    conflicts: [...found].flatMap(([policy, x]) => x ? [] : [policy]),
  };
}

export function policyTrails(data: IcmSnapshots) {
  return reviewedPolicies(data).trails.filter(t => t.visits.length > 1);
}

// Keep the pre-existing automatic MTD transfer small and separate. An invalid
// preview must never fall through to a server write, even if its kind is missing.
const pair = z.strictObject({ gross: amount, net: amount });
const month = z.strictObject({ month: z.string().refine(isMonth), life: pair, health: pair, total: pair });
const week = z.number().int().min(1).max(53);
const mtd = z.strictObject({
  payee, selectedPayee: payee, scope: z.literal('Personal'), week, selectedWeek: week, asOf: date, months: z.tuple([month, month]),
});

export function decodeIcmInput(value: string, expected: number) {
  if (!value || value.length > 131072 || new TextEncoder().encode(value).length > 131072) return null;
  let x: unknown;
  try { x = JSON.parse(value); } catch { return null; }
  if (x && typeof x === 'object' && 'kind' in x) {
    const result = x.kind === 'weeklyPreview' ? weeklyReports.safeParse(x) : wgb.safeParse(x);
    if (!result.success) return null;
    return { body: { action: 'icmIdentity', payee: result.data.payee }, preview: result.data };
  }
  if (value.length > 3800) return null;
  if (payee.safeParse(x).success) return { body: { action: 'icmIdentity', payee: x }, preview: null };
  const report = mtd.safeParse(x);
  return report.success ? { body: { action: 'icmMTD', expected, report: report.data }, preview: null } : null;
}

const key = (v: string) => v.toUpperCase().normalize('NFC').replace(/[.]/g, '').replace(/\s+/g, ' ').trim();
function nameFits(raw: string, saved: string) {
  const parts = key(raw).split(',').map(x => x.trim());
  const name = parts.length === 2 ? parts[1] + ' ' + parts[0] : parts[0];
  const target = key(saved);
  if (parts.length > 2 || !target.includes(' ') || target === 'NO NAME ON THIS SALE') return false;
  return name === target || name.replace(/^([^ ]+) [A-Z] (.+)$/, '$1 $2') === target;
}

type Evidence = Pick<PolicyRows, 'policy' | 'writer' | 'person'> & { events: Event[] };
function link(p: Pilot, row: Evidence) {
  const policies = Object.values(p.doc.policies);
  const exact = policies.filter(x => x.number.trim().toUpperCase() === row.policy.toUpperCase());
  const held = (reason: string) => ({ match: 'review' as const, reason, id: null, policy: null });
  if (exact.length) {
    if (exact.length !== 1) return held('Multiple saved policies have this number.');
    const policy = exact[0];
    if (policy.writer && key(policy.writer) !== key(row.writer)) return held('Check the writing agent.');
    const id = policy.insuredId, person = id && p.people.get(id);
    if (!id || !person || person.hold || person.again) return held('Confirm the insured on this policy.');
    if (!nameFits(row.person, person.name)) return held('Policy number found. Insured names differ.');
    return { match: 'policy' as const, reason: 'Policy and name match', id, policy: policy.id };
  }
  if (policies.some(x => x.number.replace(/^0+/, '') === row.policy.replace(/^0+/, ''))) return held('Check the leading zeros in the policy number.');
  // A household can have several insureds. Look at each original sale amount
  // individually, including a sale later marked No prod. Never use a net amount.
  const choices = p.closes.flatMap(c => c.insureds).filter(i => nameFits(row.person, i.name) && i.original > 0 &&
    row.events.some(e => Math.abs(e.alp) === i.original));
  if (!choices.length) return held('No matching policy or sale found.');
  const person = choices[0];
  if (choices.length !== 1 || !person.id || person.again || person.hold || !person.counted) return held('Confirm which sale this belongs to.');
  return { match: 'possible' as const, reason: 'Possible sale by name and original ALP', id: person.id, policy: null };
}

export function actionFor(e: Event) {
  if (e.section === 'Business in Hold Queue') return 'On hold at submission. Look for a later release.';
  if (e.section === 'Released from Hold Queue') return 'Released from hold. Check Advance Details for credit.';
  if (e.section === 'Immediate Release') return 'Immediate release. Check Advance Details for credit.';
  if (e.type === 'WTH') return 'Withdrawal. Check any earlier reversal.';
  if (e.type === 'CAN') return 'Cancellation. Verify the saved status.';
  if (e.trailer === 'IPNS2') return 'Second returned draft. Check for a withdrawal.';
  if (e.trailer === 'IPNSF') return 'Insufficient funds. Check MODs and later drafts.';
  if (e.trailer === 'IPINV') return 'Invalid bank account. Check MODs.';
  if (e.section === 'Returned Initial Premium') return 'Check the return and any paired replacement.';
  if (e.section === 'Lost Business') return 'Check the loss and any earlier reversal.';
  if (e.trailer === 'NOPRD') return 'Check for a later production entry.';
  if (e.trailer === 'NOADV') return 'No advance. Verify the posted production.';
  return '';
}

// Apply the same identity and competing-candidate checks to a single
// statement and to the combined evidence from the reviewed archive.
export function matchEvidence<T extends Evidence>(p: Pilot, rows: T[]) {
  const checked = rows.map(row => ({ row, link: link(p, row) }));
  const counts = new Map<string, number>();
  for (const { link: { id } } of checked) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return checked.map(({ row, link }) => link.match === 'possible' && link.id && counts.get(link.id)! > 1
    ? { row, match: 'review' as const, reason: 'Several policies point to one possible sale.', id: null, policy: null }
    : { row, ...link });
}

export function comparePolicies(p: Pilot, data: WeeklyPreview) {
  const credits = liveCredits(p.doc);
  return matchEvidence<PolicyRows>(p, data.rows).map(({ row, match, reason, id, policy }) => {
    const saved = id ? p.people.get(id) : null;
    const events = row.events.map(event => {
      const action = actionFor(event);
      if (!('impact' in event)) return { event, action, comparison: '' };
      if (!event.impact) return { event, action, comparison: 'Zero posted production. No extra deduction.' };
      if (!policy) return { event, action, comparison: '' };
      const sameDay = credits.filter(c => c.policyId === policy && c.run === event.run);
      const sameImpact = sameDay.filter(c => c.net === event.impact || c.gross === event.impact);
      const ambiguous = row.events.filter(e => 'impact' in e && e.run === event.run && e.impact === event.impact).length > 1;
      const match = sameImpact[0];
      const comparison = ambiguous || sameImpact.length > 1 ? 'Several similar entries. Verify the report references.' :
        match ? 'Same date and amount on saved ' + (match.net === match.gross ? 'gross and net' : match.net === event.impact ? 'net' : 'gross') + ' · ' + match.month :
          sameDay.length ? 'Saved amounts on this run date differ.' : 'No saved credit on this run date.';
      return { event, action, comparison };
    });
    return {
      row, events, match, reason,
      saved: saved?.id ? { id: saved.id, name: saved.name, original: saved.original, status: statusOf(p, saved.id).text } : null,
    };
  });
}
