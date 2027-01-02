// A read-only view. Nothing here writes to the pilot, changes credit, creates
// a task, or decides that a client needs to be contacted.
import { dayTextY, daysBetween, monthText, usd } from './basics';
import type { BridgeReview } from './bridge';
import type { Credit } from './doc';
import { liveCredits, monthView } from './icm';
import { matchEvidence, reviewedPolicies, type IcmSnapshots } from './icmPreview';
import { dueText, type Pilot, type Row } from './view';

export const groups = { mod: 'MODs', draft: 'Draft issues', held: 'Held', loss: 'Loss review', credit: 'Credit checks', impact: 'Impact checks' };
export type Group = keyof typeof groups;
export interface RequiredAction {
  key: string; group: Group; rank: number; date: string; name: string; policy?: string;
  title: string; next: string; when: string; source: string; evidence: string[];
  person?: string | null; possible?: boolean; reviewIds?: string[]; task?: Row; month?: string;
}

/** Evidence from a report preview that clears within the hour. Saved weeks and saved rows are not temporary. */
export const isTemporary = (a: Pick<RequiredAction, 'source'>) => /(review|temporary preview)$/.test(a.source);

// Use unresolved report hints only to withhold an all-clear. An ambiguous
// loss is never presented as the confirmed status of a particular sale.
export function salesAttention(checks: RequiredAction[]) {
  const alerts = new Map<string, RequiredAction>();
  for (const a of checks) {
    if (!['draft', 'loss', 'held'].includes(a.group)) continue;
    if (a.person && !a.possible && !alerts.get(a.person)?.person) alerts.set(a.person, a);
    for (const id of a.reviewIds ?? []) if (!alerts.has(id)) alerts.set(id, a);
  }
  return alerts;
}

const returns = new Map([
  ['IPNSF', 'Insufficient funds'], ['IPNS2', 'Second returned draft'], ['IPINV', 'Invalid account'],
  ['IPACL', 'Closed account'], ['IPSTP', 'Stopped payment'], ['IPNAT', 'Unauthorized draft'],
  ['IPAFZ', 'Frozen account'], ['IPREJ', 'Rejected draft'],
]);
const terminal = new Map([
  ['CAN', 'Cancellation'], ['WTH', 'Withdrawal'], ['NTO', 'Not taken'], ['LAP', 'Lapse'], ['DCL', 'Decline'],
]);

function savedMods(p: Pilot): RequiredAction[] {
  return [...p.todo, ...p.waiting].filter(r => r.kind === 'mod').map(r => {
    const waiting = r.item?.state === 'waiting';
    const when = r.due ? dueText(r.due, p.today) : waiting ? 'Waiting' : 'Open';
    return {
      key: 'mod|' + r.key, group: 'mod', name: r.name, policy: r.policy?.number,
      rank: r.urgency === 'overdue' ? 0 : r.urgency === 'today' ? 1 : r.warn || r.urgency === 'soon' ? 2 : waiting ? 8 : 4,
      date: r.due ?? '9999', when, title: r.text, next: r.warn ?? r.next, source: 'Saved in Dispatch',
      evidence: [r.title, r.due && 'Due ' + dayTextY(r.due), waiting && r.item?.reply?.what, r.warn && r.next].filter(Boolean) as string[],
      person: r.insuredId, task: r,
    };
  });
}

type Trail = ReturnType<typeof reviewedPolicies>['trails'][number];
type Event = Trail['visits'][number]['events'][number];
type Posted = Extract<Event, { impact: number }>;
type Queue = Extract<Event, { submitted: string }>;

function movements(events: Pick<Posted, 'run' | 'impact'>[]) {
  const byDay = new Map<string, number>();
  for (const e of events) byDay.set(e.run, (byDay.get(e.run) ?? 0) + e.impact);
  return [...byDay].sort(([a], [b]) => a.localeCompare(b));
}

// Two printed months may have entries on the same date. Offsets are
// meaningful only within one policy, month and run.
function savedMovements(rows: Credit[]) {
  const byMonth = new Map<string, Credit[]>();
  for (const c of rows) {
    if (!byMonth.has(c.month)) byMonth.set(c.month, []);
    byMonth.get(c.month)!.push(c);
  }
  return [...byMonth].flatMap(([month, list]) => movements(list.map(c => ({ run: c.run, impact: c.net })))
    .map(([run, net]) => ({ month, run, net }))).sort((a, b) => a.run.localeCompare(b.run));
}

function describe(t: Trail) {
  return t.visits.flatMap(v => v.events.map(e => [
    v.period, e.section, e.line, e.type, e.trailer,
    'impact' in e ? 'Run ' + dayTextY(e.run) + ' · ' + usd(e.impact, true) + ' production'
      : 'Submitted ' + dayTextY(e.submitted) + ' · ' + usd(e.alp) + ' annualized',
  ].filter(Boolean).join(' · ')));
}

// Keep masked Impact checks separate. Two policies may end in the same
// four characters. Only the personal ICM comparator can open a linked sale.
export function impactChecks(review?:BridgeReview|null):RequiredAction[]{
  if(!review)return [];
  const result:RequiredAction[]=[];
  for(const [i,row] of review.cases.entries()){
    const mod=row.source==='MODs';
    const issue=/\b(?:IPNSF|IPNS2|IPINV|returned items|bad ACH)\b/i.test(row.status);
    const ask=/\b(?:hold|incomplete|sales notes|requirements pending|needs review|pending underwriting|denied)\b/i.test(row.status);
    const loss=/\b(?:withdrawn|cancel(?:ed|led)?|declined|lapsed|DCL|WTH)\b/i.test(row.status);
    if(!issue && !ask && !loss && (!mod || /^(?:closed|resolved)$/i.test(row.status)))continue;
    const partial=review.sources.find(x=>x.source===row.source)?.partial;
    result.push({key:'impact|'+i,group:'impact',rank:issue?3:mod?4:6,date:'',name:row.source,
      policy:row.tail?'••••'+row.tail:undefined,when:'Verify in Impact',
      title:row.status.startsWith('Filter ·')?'Check the filtered MOD list':row.status,
      next:mod?'Open the original MOD and confirm the insured, requirement and due date.':
        loss?'Check the effective date and signed ICM changes before counting a loss.':
        issue?'Check the draft and any later correction in Impact.':'Check current requirements and sales notes in AWS.',
      source:'Impact review',evidence:[row.status,row.match==='exact' ? 'Assistant match · verify full policy' : row.reason,row.icmStatus,
        partial?'Only part of the list was reviewed.':'', 'Check the full policy number. This entry has no automatic link to a sale.'].filter(Boolean)});
  }
  for(const m of review.months){
    if(m.status!=='conflict' && m.payment!=='review' && m.cleared!==false)continue;
    result.push({key:'ledger|'+m.month,group:'impact',rank:6,date:m.month,name:monthText(m.month),when:'Reconcile',
      title:m.status==='conflict'?'Ledger figures disagree':m.payment==='review'?'Payment needs review':'Check the clearing entry',
      next:'Compare the release with the source statements in Backend.',source:'Impact review',
      evidence:[m.status==='conflict'?'Check all agent accounts against the previous month’s ledger.':'',
        m.payment==='review'?'Verify the cycle and amount in Agent Payment Summary.':'',
        m.cleared===false?'Check ACT clearing entries in the following ledger.':''].filter(Boolean)});
  }
  return result;
}
export function requiredActions(p: Pilot, data: IcmSnapshots = {}, review?:BridgeReview|null) {
  const out = [...savedMods(p),...impactChecks(review)];
  const credits = liveCredits(p.doc);
  const byPolicy = new Map<string, typeof credits>();
  for (const c of credits) if (c.policyId) {
    if (!byPolicy.has(c.policyId)) byPolicy.set(c.policyId, []);
    byPolicy.get(c.policyId)!.push(c);
  }
  const covered = new Set<string>(), handledDraft = new Set<string>();
  const reviewedThrough = new Map<string, string>();
  const provisional = new Map<string, RequiredAction>();
  const { trails, conflicts } = reviewedPolicies(data);
  const linkedNumbers = new Set(Object.values(p.doc.policies).map(row => row.number.toUpperCase()));
  const outsideBook = (number: string) => data.archiveOnly?.has(number.toUpperCase()) && !linkedNumbers.has(number.toUpperCase());
  const origin = (number: string) => data.archiveOnly?.has(number.toUpperCase()) ? 'Saved weekly history' :
    data.mixed?.has(number.toUpperCase()) ? 'Weekly history and temporary preview' : 'ICM review';
  for (const number of conflicts) if (!outsideBook(number)) out.push({
    key: 'conflict|' + number, group: 'credit', name: 'Policy ' + number, title: 'Conflicting report details',
    rank: 3, date: '', when: 'Verify identity', source: origin(number), next: 'Check the writer and insured in the original statements.',
    evidence: ['These entries were kept separate. No sale was selected.'],
  });

  const matches = matchEvidence(p, trails.map(t => ({ ...t, events: t.visits.flatMap(v => v.events) })));
  for (const result of matches) {
    const { row, match, id, policy, reason } = result;
    // Suppress only unrelated archive entries. Ambiguity is itself a reason
    // to check an adverse event, though never a basis to assign it.
    if (match === 'review' && result.unrelated && outsideBook(row.policy)) continue;
    const exact = match === 'policy' ? policy : null;
    const saved = exact ? byPolicy.get(exact) ?? [] : [];
    const tags = exact && id ? p.doc.tracks[id]?.tags : undefined;
    const prior = savedMovements(saved);
    const savedCredit = prior.filter(m => m.net > 0).at(-1)?.run ?? '';
    const savedLoss = prior.filter(m => m.net < 0).at(-1)?.run ?? '';
    const posted = row.events.filter((e): e is Posted => 'impact' in e).sort((a, b) => a.run.localeCompare(b.run));
    const runs = movements(posted);
    const positive = runs.filter(([, n]) => n > 0).at(-1)?.[0] ?? '';
    const credit = positive > savedCredit ? positive : savedCredit;
    const negative = runs.filter(([, n]) => n < 0).at(-1);
    const end = posted.filter(e => terminal.has(e.type) || e.section === 'Lost Business').at(-1);
    const draft = posted.filter(e => returns.has(e.trailer) || e.section === 'Returned Initial Premium').at(-1);
    const name = exact && id ? p.people.get(id)?.name ?? row.person : row.person;
    const base = { name, policy: row.policy, person: id, possible: match === 'possible', source: origin(row.policy),
      ...(match === 'review' && result.reviewIds.length ? { reviewIds: result.reviewIds } : {}),
      evidence: [reason, ...describe(row)] };
    const add = (group: Group, rank: number, day: string, title: string, next: string) => {
      const action = { ...base, key: group + '|' + row.policy, group, rank, date: day, when: dayTextY(day), title, next };
      out.push(action);
      if (id && match === 'possible') provisional.set(id, action);
    };

    // Archive visits have already been sorted by reporting year and week.
    // A production date printed on a held application does not release it.
    // Keep each reported line of business separate. A LIFE release cannot
    // remove an A&H hold from the same submission. Saved credit has no line,
    // so it cannot settle one of several lines by itself.
    const lineOf = (e: Queue | Posted) => e.line.trim().toUpperCase();
    const submission = (e: Queue) => JSON.stringify([e.submitted, lineOf(e)]);
    const multipleLines = new Set(row.events.map(lineOf)).size > 1;
    const held = new Map<string, Queue>();
    let released: Queue | undefined;
    for (const v of row.visits) {
      const queue = v.events.filter((e): e is Queue => 'submitted' in e);
      for (const e of queue) if (e.section === 'Business in Hold Queue') held.set(submission(e), e);
      for (const e of queue) if (e.section !== 'Business in Hold Queue') {
        if (e.section === 'Released from Hold Queue') held.delete(submission(e));
        if (!released || e.submitted >= released.submitted) released = e;
      }
    }
    const outstanding = [...held.values()].filter(e => {
      if (!multipleLines) return e.submitted > credit && e.submitted > (end?.run ?? '');
      const sameLine = posted.filter(x => lineOf(x) === lineOf(e) && x.run >= e.submitted);
      return !sameLine.some(x => terminal.has(x.type) || x.section === 'Lost Business') &&
        !movements(sameLine).some(([, n]) => n > 0);
    }).sort((a, b) => a.submitted.localeCompare(b.submitted));
    const hold = outstanding[0];
    const terminalDay = [tags?.withdrawn?.day, tags?.canceled?.day].filter((d): d is string => !!d).sort().at(-1) ?? '';
    if (hold && terminalDay < hold.submitted) {
      const detail = outstanding.map(e => e.line + ' ' + usd(e.alp)).join(' · ');
      add('held', 3, hold.submitted, 'Held at submission · ' + detail + ' ALP',
        'Check later Weekly Submit reports for a release. Confirm credit in Advance Details.');
    }

    // A returned draft can be an offset pair with no money lost. A later
    // withdrawal may carry zero after a separate signed reversal.
    const lossDay = [negative?.[0] ?? '', end?.run ?? ''].sort().at(-1)!;
    const bank = draft && draft.run > terminalDay && (!end || draft.run > end.run) && draft.run >= credit;
    const openLoss = !!lossDay && lossDay >= credit && lossDay > terminalDay && lossDay >= savedLoss &&
      !(bank && draft.run === lossDay);
    if (exact) {
      reviewedThrough.set(exact, openLoss || bank ? [positive, lossDay].sort().at(-1)! : positive);
      if (id && tags?.nsf && (end?.run ?? '') >= tags.nsf.day) handledDraft.add(id);
    }
    if (openLoss) {
      const reason = end?.run === lossDay ? terminal.get(end.type) ?? 'Lost business' : 'Production reversal';
      const reversal = negative && negative[0] >= credit ? usd(negative[1]) + ' posted ' + dayTextY(negative[0]) : 'No negative row verified';
      const prompt = end?.impact === 0 ? 'The final event posted $0. Check the earlier reversal before recording a loss.'
        : 'Verify the policy status and run date before recording a change.';
      add('loss', 4, lossDay, reason + ' · ' + reversal, prompt);
    }
    if (bank && draft) {
      const issue = returns.get(draft.trailer) ?? 'Returned initial premium';
      const impact = runs.find(([d]) => d === draft.run)![1];
      add('draft', 2, draft.run, issue + (draft.trailer ? ' · ' + draft.trailer : ''),
        'Check Impact MODs and Conservation for a correction or later draft. ' + usd(impact, true) + ' production on this run.');
      if (exact && id) handledDraft.add(id);
    }

    // A provisional match can prompt review, never establish a credit.
    const uncredited = released && released.submitted > credit && !hold && !openLoss && !bank && !tags?.netted &&
      !terminalDay && !end && !(exact && id && p.people.get(id)?.noProdAt != null);
    if (uncredited && released) {
      add('credit', 5, released.submitted, released.section === 'Immediate Release' ? 'Immediate release · verify credit' : 'Released from hold · verify credit',
        'Find the signed production row in Weekly Advance Details.');
    } else if (!hold && !openLoss && !bank && !exact && positive) {
      add('credit', 6, positive, match === 'possible' ? 'Possible sale · verify policy' : 'Posted policy needs a match',
        'Verify the insured, writer and policy number before linking a sale.');
    }
    if (exact && id && (credit || hold || openLoss || bank || uncredited || end)) covered.add(id);
  }

  // Saved ledger rows survive disconnect. Keep each policy independent and
  // exclude voided entries. Compare only signed production, never face ALP.
  for (const [policyId, rows] of byPolicy) {
    const policy = p.doc.policies[policyId], id = policy?.insuredId;
    if (!id || !p.people.has(id)) continue;
    const moves = savedMovements(rows);
    if (moves.some(m => m.net !== 0)) covered.add(id);
    const lastRun = moves.filter(m => m.net !== 0).at(-1)?.run;
    if (!lastRun || lastRun <= (reviewedThrough.get(policyId) ?? '')) continue;
    const tags = p.doc.tracks[id]?.tags;
    if ([tags?.canceled, tags?.withdrawn].some(t => t && t.day >= lastRun)) continue;
    for (const last of moves.filter(m => m.run === lastRun && m.net < 0)) {
      out.push({ key: 'lossSaved|' + policyId + '|' + last.month, name: p.people.get(id)!.name, policy: policy.number, person: id,
        group: 'loss', rank: 4, when: dayTextY(last.run), date: last.run, source: 'Saved ICM rows',
        title: usd(last.net) + ' net movement · ' + monthText(last.month), next: 'Check the reason for the reduction and confirm the sale status.',
        evidence: rows.map(c => dayTextY(c.run) + ' · ' + monthText(c.month) + ' · ' + usd(c.net, true) + ' net') });
    }
  }

  const soldDays = new Map(p.closes.flatMap(c => c.insureds.map(i => [i.id, c.day] as const)));
  for (const [id, person] of p.people) {
    const track = p.doc.tracks[id], tags = track?.tags, stages = track?.stages;
    if (person.hold || person.again || !person.counted || tags?.canceled || tags?.withdrawn) continue;
    if (tags?.nsf && !handledDraft.has(id) && (!tags.netted || tags.netted.day < tags.nsf.day)) {
      out.push({ key: 'nsf|' + id, name: person.name, person: id, group: 'draft', rank: 2, when: dayTextY(tags.nsf.day), date: tags.nsf.day,
        source: 'Saved in Dispatch', title: 'Insufficient funds', next: 'Check the next draft and confirm whether a MOD is open.',
        evidence: [tags.nsf.note || 'Insufficient funds marked on the sale.'] });
      continue;
    }
    if (covered.has(id) || tags?.netted || person.noProdAt != null || person.countable <= 0) continue;
    const sold = soldDays.get(id)!;
    if (sold > p.today) continue;
    const possible = provisional.get(id);
    if (possible) {
      possible.evidence.push('Possible Dispatch sale · ' + dayTextY(sold) + ' · ' + usd(person.original) + ' ALP. No confirmed credit recorded.');
      continue;
    }
    const age = daysBetween(sold, p.today);
    const next = stages?.uploaded || tags?.showing ? 'Check Weekly Advance Details for a signed credit.'
      : stages?.sga ? 'Check Weekly Submit for a hold or release.' : 'Check AWS sales notes and the SGA approval date first.';
    out.push({ key: 'sold|' + id, group: 'credit', rank: stages?.sga || stages?.uploaded || tags?.showing ? 6 : 7,
      date: sold, name: person.name, person: id, when: age === 0 ? 'Sold today' : 'Sold ' + age + (age === 1 ? ' day ago' : ' days ago'),
      source: 'Dispatch sale', title: 'No credit recorded · ' + usd(person.original) + ' ALP', next,
      evidence: ['Sold ' + dayTextY(sold) + ' · ' + person.type, 'A missing policy credit can mean the relevant week has not been reviewed.'] });
  }

  // Compare consecutive net snapshots of the same printed month only.
  // Weekly previews cannot establish which month an adjustment belongs to.
  for (const month of p.months) {
    const net = monthView(p.doc, month).net;
    // A month can grow overall and still be short of the signed rows.
    if (!net?.before || net.change == null) continue;
    const delta = credits.filter(c => c.month === month && c.run > net.before!.asOf && c.run <= net.asOf).reduce((s, c) => s + c.net, 0);
    const gap = net.change - delta;
    if (gap >= 0) continue;
    out.push({ key: 'month|' + month, group: 'loss', rank: 5, date: net.asOf, name: monthText(month), month, when: dayTextY(net.asOf),
      title: usd(gap) + (net.change < 0 ? ' unexplained net change' : ' difference from saved rows'), source: 'Saved MTD reports',
      next: 'Compare the two reports with the archive. This difference may include missing or backdated rows.',
      evidence: [dayTextY(net.before.asOf) + ' · ' + usd(net.before.value) + ' net', dayTextY(net.asOf) + ' · ' + usd(net.value) + ' net',
        usd(delta, true) + ' in saved rows during this interval. This comparison does not add another loss.'] });
  }
  return out.sort((a, b) => a.rank - b.rank || a.date.localeCompare(b.date) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}
