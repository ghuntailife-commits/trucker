// Session previews remain separate from explicitly saved archive rows.
import { weeklyReports, payee, mtd, wgb, type WeeklyPreview, type WgbPreview } from './icmSchemas';
export { weeklyReports, type WeeklyPreview, type WgbPreview } from './icmSchemas';
import type { Doc } from './doc';
import { liveCredits } from './icm';
import { daysBetween } from './basics';
import { statusOf, type Pilot } from './view';

type PolicyRows = WeeklyPreview['rows'][number];
type Event = PolicyRows['events'][number];
export type IcmSnapshots = Partial<Record<'submit' | 'advance', WeeklyPreview>> & { wgb?: WgbPreview; history?: WeeklyPreview[]; archiveOnly?: Set<string>; mixed?: Set<string> };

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

// Saved weeks never contain the payee. Both sources passed the same server
// identity gate. A temporary look at the same period replaces it on screen
// only. Disconnecting restores the untouched saved version.
export function withArchive(doc:Doc, preview:IcmSnapshots):IcmSnapshots {
  const saved=Object.values(doc.weekly ?? {});
  if (!saved.length) return preview;
  const rows=new Map<string,WeeklyPreview>();
  const put=(w:WeeklyPreview)=>rows.set(w.source+'|'+statement(w),{...w,payee:'owner'});
  // Track the origin of evidence separately. An explicit preview can ask
  // for review of unmatched rows, a historical import cannot do so by itself.
  const archiveOnly=new Set<string>(), mixed=new Set<string>();
  const live=preview.history ?? [preview.submit,preview.advance].filter((w):w is WeeklyPreview=>!!w);
  const overlay=new Set(live.map(w=>w.source+'|'+statement(w)));
  for (const w of saved) {
    const report={...w,payee:'owner'};
    if (overlay.has(w.source+'|'+statement(report))) continue;
    put(report);
    for(const row of w.rows)archiveOnly.add(row.policy.toUpperCase());
  }
  for(const w of live) {
    put(w);
    for(const row of w.rows) {
      const key=row.policy.toUpperCase();
      if(archiveOnly.delete(key))mixed.add(key);
    }
  }
  const history=[...rows.values()].sort((a,b)=>statement(a)-statement(b));
  return {history, archiveOnly, mixed, wgb:preview.wgb, submit:history.filter(w=>w.source==='submit').at(-1),
    advance:history.filter(w=>w.source==='advance').at(-1)};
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
// Review hints can prevent a premature all-clear. They never supply a
// linked person or policy, a credit, or an entry in a person's timeline.
function held(reason: string, ids: (string | null)[] = [], unrelated = false) {
  return { match: 'review' as const, reason, id: null, policy: null, unrelated,
    reviewIds: [...new Set(ids.filter((id): id is string => !!id))] };
}
const numberHint = (number: string) => number.trim().toUpperCase().replace(/^0+/, '');
function link(p: Pilot, row: Evidence) {
  const policies = Object.values(p.doc.policies);
  const exact = policies.filter(x => x.number.trim().toUpperCase() === row.policy.toUpperCase());
  if (exact.length) {
    if (exact.length !== 1) return held('Multiple saved policies have this number.');
    const policy = exact[0];
    if (policy.writer && key(policy.writer) !== key(row.writer)) return held('Check the writing agent.');
    const id = policy.insuredId, person = id && p.people.get(id);
    if (!id || !person || person.hold || person.again) return held('Confirm the insured on this policy.');
    if (!nameFits(row.person, person.name)) return held('Policy number found. Insured names differ.');
    return { match: 'policy' as const, reason: 'Policy and name match', id, policy: policy.id };
  }
  const padded = policies.filter(x => numberHint(x.number) === numberHint(row.policy));
  if (padded.length) return held('Check the leading zeros in the policy number.', padded.map(x => x.insuredId));
  // Compare each insured's original amount, even on a later No prod sale.
  // The amount and date must come from the same event. A later release or
  // run cannot turn an older submission into evidence for a new sale.
  const late: (string | null)[] = [];
  const choices = p.closes.flatMap(c => c.insureds.filter(i => {
    if (i.original <= 0 || !nameFits(row.person, i.name)) return false;
    const amounts = row.events.filter(e => Math.abs(e.alp) === i.original);
    if (amounts.some(e => ('submitted' in e ? e.submitted : e.run) >= c.day)) return true;
    // A sale logged the day after submission merits a warning only. It
    // must not compete with a fully dated candidate or borrow a later run.
    if (amounts.some(e => 'submitted' in e && daysBetween(e.submitted, c.day) === 1)) late.push(i.id);
    return false;
  }));
  if (!choices.length) return late.length
    ? held('ICM submission is one day before a similar Dispatch sale. Verify both dates.', late)
    : held('No matching policy or sale found.', [], true);
  const person = choices[0];
  if (choices.length !== 1 || !person.id || person.again || person.hold || !person.counted) return held('Confirm which sale this belongs to.', choices.map(i => i.id));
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
    ? { row, ...held('Several policies point to one possible sale.', [link.id]) }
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
