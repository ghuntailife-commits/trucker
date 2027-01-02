// Follow a Dispatch submission cohort. Only a saved policy link can put ICM
// dollars beside a sale. An upload, manual mark or weekly preview cannot.
import { dayOf, daysBetween } from './basics';
import { STAGES, type Item } from './doc';
import { liveCredits } from './icm';
import { assignedMonth, salesIn, type Insured } from './sales';
import type { Pilot, Row } from './view';

export const pipelineLabels = {
  sold: 'Sold in Dispatch', sent: 'Transmitted', submitted: 'AWS submitted', cleared: 'Notes cleared',
  sga: 'SGA approved', uploaded: 'In ICM', posted: 'ICM row matched',
};
export type PipelineStage = keyof typeof pipelineLabels;
export interface PipelineRow {
  key: string; id: string | null; name: string; insured: Insured; day: string; month: string;
  stage: PipelineStage; label: string; dates: Partial<Record<PipelineStage, string>>;
  /** Days since the last dated case movement, including a reply or adjustment. */
  age: number;
  /** Countable Dispatch ALP and linked ICM rows for the same printed month, in cents. */
  submitted: number | null; gross: number | null; net: number | null; otherMonths: string[];
  flags: string[]; next: string; action: Row | null; review: boolean;
  /** The day the oldest open note was opened. Null when any open note has no date. */
  noteOpened: string | null;
}

const follow: Record<PipelineStage, string> = {
  sold: 'Confirm submission in AWS', sent: 'Check the AWS submission date',
  submitted: 'Check AWS sales notes', cleared: 'Check for SGA approval',
  sga: 'Check Weekly Submit for a hold or release', uploaded: 'Check Weekly Advance Details',
  posted: 'Review the matched policy',
};
const isNote = (i: Item) => i.kind === 'note' || i.kind === 'form' || i.kind === 'underwriter';

function byPerson<T>(list: T[], owner: (item: T) => string | null | undefined) {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const id = owner(item);
    if (!id) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id)!.push(item);
  }
  return (id: string | null) => id ? map.get(id) ?? [] : [];
}

export function pipeline(p: Pilot, selected: string | null, tz = 'America/New_York'): PipelineRow[] {
  const rows: PipelineRow[] = [], seen = new Set<string>();
  const policiesOf = byPerson(Object.values(p.doc.policies), x => x.insuredId);
  const itemsOf = byPerson(Object.values(p.doc.items), x => x.insuredId);
  const creditsOf = byPerson(liveCredits(p.doc), x => x.policyId && p.doc.policies[x.policyId]?.insuredId);
  const workOf = byPerson([...p.todo, ...p.waiting].filter(r => r.item), r => r.insuredId);
  for (const c of salesIn(p.closes, selected, tz)) for (const i of c.insureds) {
    // The sales model counts identical copies once and conflicting copies zero times.
    if (seen.has(i.spot)) continue;
    seen.add(i.spot);
    const id = i.id, track = id ? p.doc.tracks[id] : undefined, tags = track?.tags;
    const month = selected ?? assignedMonth(i, tz);
    const credits = creditsOf(id), matched = credits.filter(x => x.month === month);
    const otherMonths = [...new Set(credits.map(x => x.month))].filter(x => x !== month).sort().reverse();
    const sum = (side: 'gross' | 'net') => matched.length ? matched.reduce((n, x) => n + x[side], 0) : null;
    const gross = sum('gross'), net = sum('net');
    const items = itemsOf(id);
    const open = items.filter(x => x.state !== 'done');
    const action = workOf(id)[0] ?? null;
    const dates: PipelineRow['dates'] = { sold: c.day };
    let stage: PipelineStage = 'sold';
    for (const s of STAGES) {
      const stamp = track?.stages[s.id];
      if (stamp) { stage = s.id; dates[stage] = stamp.day; }
    }
    // Keep gaps in the evidence visible. A later milestone is not a date for an earlier one.
    if (tags?.showing || tags?.netted) stage = 'uploaded';
    if (matched.length) {
      stage = 'posted';
      // liveCredits sorts by run, then sequence. The displayed net includes
      // every saved adjustment, so date it to the latest included run.
      dates.posted = matched[matched.length - 1].run;
    }
    const last = [
      ...Object.values(dates), ...(tags ? Object.values(tags).map(t => t.day) : []),
      ...credits.map(x => x.run),
      ...items.flatMap(x => [x.opened, x.reply?.day, x.answer?.day]),
      i.noProdAt == null ? null : dayOf(i.noProdAt, tz),
    ].filter((d): d is string => !!d).sort().at(-1)!;
    const flags: string[] = [];
    let next = follow[stage];
    if (otherMonths.length) {
      flags.push('Other ICM month');
      next = 'Compare credits by report month';
    }
    if (matched.some(x => x.net < 0 || x.gross < 0)) {
      flags.push('Negative adjustment');
      next = 'Verify the reversal and any correction in ICM';
    }
    if (matched.length && (net !== i.countable || gross !== i.countable)) {
      flags.push('ALP differs');
      next = 'Compare signed rows with the sale';
    }
    if (matched.length && policiesOf(id).some(x => !matched.some(r => r.policyId === x.id))) {
      flags.push('Missing policy row');
      next = 'Check each policy in Weekly Advance Details';
    }
    if (i.noProdAt != null) {
      flags.push('No prod');
      next = 'Check the exclusion in Results';
    }
    if (tags?.withdrawn || tags?.canceled) {
      if (tags.withdrawn) flags.push('Withdrawn');
      if (tags.canceled) flags.push('Canceled');
      next = 'Verify the signed ICM adjustment';
    } else if (tags?.nsf && (!tags.netted || tags.netted.day < tags.nsf.day)) {
      flags.push('NSF');
      next = 'Check the draft in Impact';
    }
    if (open.some(x => x.kind === 'mod')) flags.push('MOD');
    const notes = open.filter(isNote);
    if (notes.length) {
      flags.push('Sales note');
      // Retain the earlier clearance stamp even after new work reopens AWS review.
      if (stage === 'cleared') stage = dates.submitted ? 'submitted' : dates.sent ? 'sent' : 'sold';
    }
    if (action) next = action.warn ?? action.next;
    if (!id || i.hold || i.again) {
      flags.push(!id ? 'Unmatched' : i.again ? 'Possible duplicate' : 'Check sale');
      next = i.hold === 'copies' ? 'Check duplicate sales in Results' : 'Confirm the Dispatch sale';
    }
    rows.push({
      key: i.spot, id, name: i.name, insured: i, day: c.day, stage, label: pipelineLabels[stage],
      dates, age: Math.max(0, daysBetween(last, p.today)), submitted: i.counted ? i.countable : null,
      month, gross, net, otherMonths,
      noteOpened: notes.length && notes.every(x => x.opened) ? notes.map(x => x.opened!).sort()[0] : null,
      flags, next, action, review: !!action || !!flags.length,
    });
  }
  return rows;
}

/** Compare a sale only to its own linked rows. Do not use the full MTD
 * figure here. It can include other production months and unrelated reversals. */
const creditConcerns = new Set(['Withdrawn', 'Canceled', 'NSF', 'Negative adjustment', 'Missing policy row']);
type Attention = { has(id:string): boolean };

export function creditState(r: PipelineRow, attention?: Attention) {
  if (r.submitted === null) return 'excluded';
  // A reversal can be followed by a replacement of the same value. Matching
  // arithmetic alone cannot clear an unresolved policy status or another month.
  if (r.otherMonths.length || r.flags.some(flag => creditConcerns.has(flag)) ||
      (r.id && attention?.has(r.id))) return 'different';
  if (r.net === null) return 'pending';
  return r.submitted === r.insured.original && r.net === r.submitted && r.gross === r.submitted ? 'aligned' : 'different';
}

export function tally(sales: PipelineRow[], attention?: Attention) {
  return sales.reduce((t,r)=>{
    if (r.submitted == null) {t.excluded++;return t;}
    const state = creditState(r,attention);
    t.original += r.insured.original;
    if (state !== 'excluded') t[state] += r.insured.original;
    return t;
  },{original:0, aligned:0, different:0, pending:0, excluded:0});
}
