import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  clearAction, counts, creditMonths, creditState, creditTotal, daysApart, dueFromDay, FORMS, formFor, history, isWaiting, lastChecked, lastVerified, markHandled, markResponded, milestones, nextAction,
  openTicket, ownDeals, queue, requestKey, reviewAll, reviewRequest, settle, settleCredits, statusLine, ticketStillGood, unmarkHandled, urgency, waitingList,
  type ActionItem, type Credit, type Deal, type QuestionnaireRequest, type SourceCheck,
} from '../src/production/deals';
import { QFORMS } from '../src/forms/questionnaires';
import { addDays, startOfDay } from '../src/rules/time';

const DAY = 86_400_000, ET = 'America/New_York';
const today = Date.UTC(2027, 0, 10, 5); // a fixed "start of today"
const ok: SourceCheck[] = (['dispatch', 'aws', 'icm', 'mods'] as const).map(source => ({ source, checkedAt: today, state: 'ok', covers: { from: today - 60 * DAY, to: today } }));
const icm = (over: Partial<SourceCheck>) => ok.map(s => (s.source === 'icm' ? { ...s, ...over } : s));
const at = (n: number) => today + n * DAY + 10 * 3_600_000;

/** POLICY_LIFECYCLE.md synthetic acceptance case, shifted to our fixed dates. */
function acceptance(): Deal {
  return {
    id: 'a', agentId: 'me', writerId: 'W1', insured: 'Test Person', contactId: 'c', appNumber: 'APP-1', policyNumber: '0012345', plan: 'WL', alp: 1200, alpType: 'Standard',
    evidence: [
      { stage: 'written', at: at(-40), seenAt: at(-40), source: 'dispatch' },
      { stage: 'submitted', at: at(-39), seenAt: at(-39), source: 'aws' },
      { stage: 'awsCleared', at: at(-38), seenAt: at(-38), source: 'aws' },
      { stage: 'sgaApproved', at: at(-37), seenAt: at(-37), source: 'aws' },
      { stage: 'icmUploaded', at: at(-37), seenAt: at(-36), source: 'icm' },
      { stage: 'posted', at: at(-35), seenAt: at(-35), source: 'icm' },
    ],
    actions: [{ id: 'mod', kind: 'mod', source: 'mods', openedAt: at(-4), dueAt: at(2), seenAt: at(-1), summary: 'Underwriting MOD', next: 'Answer it' }],
    requests: [], credits: [{ id: 'icm-1', revision: 1, month: '2026-12', period: 'Dec 2026', gross: 1200, net: 1200, postedAt: at(-35), seenAt: at(-34) }],
  };
}
const reversal: Credit = { id: 'icm-2', revision: 1, month: '2027-01', period: 'Jan 2027', gross: -1200, net: -1200, postedAt: at(-1), seenAt: at(0) };
/** Approved, not in ICM yet, nothing open. */
const approved = (): Deal => ({ ...acceptance(), evidence: acceptance().evidence.slice(0, 4), actions: [], credits: [] });
const permutations = <X,>(xs: X[]): X[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(p => [x, ...p])));

describe('Production deals', () => {
  it('shows "Netted · MOD open" and keeps credit when a MOD opens after posting', () => {
    const d = acceptance();
    expect(statusLine(d, ok)).toBe('Netted \u00b7 MOD open');
    expect(creditTotal(d)).toEqual({ gross: 1200, net: 1200 });
    const closed = clearAction(d, 'mod', at(0));
    expect(statusLine(closed, ok)).toBe('Posted');
    expect(creditTotal(closed)).toEqual({ gross: 1200, net: 1200 });
  });
  it('treats missing evidence as unknown, not as passed', () => {
    const d = acceptance();
    d.evidence = d.evidence.filter(e => e.stage !== 'awsCleared');
    expect(milestones(d).find(x => x.id === 'awsCleared')!.at).toBeNull();
    expect(lastVerified(d)!.stage).toBe('posted');
  });
  it('a deal with no evidence is unknown, with no made-up date', () => {
    const d: Deal = { ...acceptance(), evidence: [], actions: [], credits: [] };
    expect(lastVerified(d)).toBeNull();
    expect(lastChecked(d)).toBeNull();
    expect(statusLine(d, ok)).toBe('Status unknown \u00b7 nothing read yet');
    expect(history(d)).toEqual([]);
  });
  it('a prepared response or dropping off a list never clears an item', () => {
    let d = markResponded(acceptance(), 'mod', at(0));
    d = { ...d, actions: d.actions.map(a => ({ ...a, missingSince: at(0) })) };
    expect(statusLine(d, ok)).toBe('Netted \u00b7 MOD open');
    expect(queue([d], ok, today)).toHaveLength(1);
  });
  it('orders the queue overdue first, then by due date, then sales notes before Conservation before MODS', () => {
    const base = acceptance();
    const mk = (id: string, kind: 'mod' | 'conservation' | 'salesNote', due: number): Deal => ({ ...base, id, actions: [{ ...base.actions[0], id, kind, dueAt: due }] });
    const q = queue([mk('m', 'mod', at(0)), mk('c', 'conservation', at(0)), mk('s', 'salesNote', at(0)), mk('o', 'mod', at(-1))], ok, today);
    expect(q.map(i => i.deal.id)).toEqual(['o', 's', 'c', 'm']);
    expect(q[0].urgency).toBe('overdue');
  });
  it('counts actions and unique policies separately', () => {
    const d = acceptance();
    d.actions.push({ ...d.actions[0], id: 'mod2' });
    expect(counts(queue([d], ok, today))).toEqual({ actions: 2, policies: 1 });
  });
  it('leaves out other agents\u2019 deals and requests', () => {
    const mine = acceptance();
    mine.requests = [{ id: 'x', noteId: 'n', agentId: 'other', writerId: 'W1', appNumber: 'APP-1', insured: 'Test Person', forms: ['Drug'], wording: 'explicit', origin: 'carrier', at: at(0) }];
    const r = ownDeals([mine, { ...acceptance(), id: 'b', agentId: 'other' }], 'me');
    expect(r.deals.map(d => d.id)).toEqual(['a']);
    expect(r.deals[0].requests).toHaveLength(0);
    expect(r.rejected).toBe(2);
  });
});

describe('ICM credit: months, corrections, reversals and repeats', () => {
  it('a reversal read three times counts once, in any order, and the MOD stays open', () => {
    for (const credits of permutations([acceptance().credits[0], reversal, { ...reversal, seenAt: at(1) }, { ...reversal, seenAt: at(2) }])) {
      const d = { ...acceptance(), credits };
      expect(creditTotal(d)).toEqual({ gross: 0, net: 0 });
      expect(creditState(d)).toBe('reversed');
      expect(statusLine(d, ok)).toBe('Credit reversed \u00b7 MOD open');
      expect(queue([d], ok, today).map(i => i.action.id)).toEqual(['mod']);
      expect(history(d).filter(h => h.text.startsWith('Jan 2027'))).toHaveLength(1);
      expect(statusLine(clearAction(d, 'mod', at(0)), ok)).toBe('Credit reversed');
    }
  });
  it('a correction replaces its own row instead of adding to it', () => {
    const fix = { ...acceptance().credits[0], revision: 2, gross: 1100, net: 1000, seenAt: at(0) };
    for (const credits of permutations([acceptance().credits[0], fix, fix])) expect(creditTotal({ ...acceptance(), credits })).toEqual({ gross: 1100, net: 1000 });
  });
  it('two different readings of one row version are flagged and never added up', () => {
    const r = settleCredits([acceptance().credits[0], { ...acceptance().credits[0], net: 900, seenAt: at(0) }]);
    expect(r.rows.map(c => c.net)).toEqual([1200]);
    expect(r.issues).toEqual(['conflictingRow']);
  });
  it('a row without its own number counts once however often it is read, and says so', () => {
    const { id: _id, ...bare } = reversal;
    const r = settleCredits([bare, { ...bare, seenAt: at(3) }]);
    expect(r.rows).toHaveLength(1);
    expect(r.issues).toEqual(['noRowId']);
  });
  it('keeps the ICM months apart and takes them from the report, not from a date', () => {
    const other: Deal = { ...acceptance(), id: 'b', credits: [{ ...acceptance().credits[0], id: 'icm-9', month: '2027-01', period: 'Jan 2027', gross: 500, net: 450 }] };
    expect(creditMonths([{ ...acceptance(), credits: [...acceptance().credits, reversal, reversal] }, other])).toEqual([
      { month: '2027-01', label: 'Jan 2027', gross: -700, net: -750, policies: 2 }, { month: '2026-12', label: 'Dec 2026', gross: 1200, net: 1200, policies: 1 }]);
    expect(creditTotal(acceptance(), '2027-01')).toEqual({ gross: 0, net: 0 });
    for (const f of ['deals', 'desk', 'sample']) expect(readFileSync(`src/production/${f}.ts`, 'utf8')).not.toMatch(/prodMonth/);
  });
  it('keeps the posting date and the date we saw it', () => {
    expect(history(acceptance()).find(h => h.text.startsWith('Dec 2026'))).toMatchObject({ at: at(-35), seenAt: at(-34) });
  });
  it.each([[-200, 'Credit reduced'], [-1500, 'Credit below zero']])('a later %s row says so', (net, word) => {
    expect(statusLine({ ...acceptance(), actions: [], credits: [...acceptance().credits, { ...reversal, gross: net, net }] }, ok)).toBe(word);
  });
  it('posted with no amount read is not called netted', () => {
    expect(statusLine({ ...acceptance(), actions: [], credits: [] }, ok)).toBe('Posted \u00b7 amount not read');
  });
});

describe('ICM coverage and competing actions', () => {
  it.each<[string, Partial<SourceCheck>, string]>([
    ['read the days after approval', {}, 'SGA approved \u00b7 awaiting ICM'],
    ['was checked before approval', { checkedAt: at(-38), covers: { from: at(-60), to: at(-38) } }, 'SGA approved \u00b7 posting unverified'],
    ['is new but only read older dates', { covers: { from: at(-60), to: at(-38) } }, 'SGA approved \u00b7 posting unverified'],
    ['is new but starts after approval', { covers: { from: at(-5), to: today } }, 'SGA approved \u00b7 posting unverified'],
    ['does not say what it read', { covers: null }, 'SGA approved \u00b7 posting unverified'],
    ['hit a sign-in screen', { state: 'login' }, 'SGA approved \u00b7 posting unverified'],
  ])('when ICM %s', (_n, over, want) => {
    expect(statusLine(approved(), icm(over))).toBe(want);
    expect(nextAction(approved(), icm(over), today)!.action.kind).toBe('icmCheck');
  });
  it('an open MOD does not hide the ICM check, and handling the MOD leaves the check', () => {
    const d = { ...approved(), actions: acceptance().actions };
    expect(queue([d], ok, today).map(i => i.action.kind)).toEqual(['mod', 'icmCheck']);
    expect(statusLine(d, ok)).toBe('SGA approved \u00b7 awaiting ICM \u00b7 MOD open');
    expect(queue([markHandled(d, 'mod', { at: at(0), by: 'me', note: 'Called' })], ok, today).map(i => i.action.kind)).toEqual(['icmCheck']);
  });
});

describe('Handled is waiting, never cleared', () => {
  it('leaves the count, stays open, and can be taken back', () => {
    const d = markHandled(acceptance(), 'mod', { at: at(0), by: 'me', note: 'Called the client' });
    expect(queue([d], ok, today)).toEqual([]);
    expect(waitingList([d], ok, today).map(i => i.action.id)).toEqual(['mod']);
    expect(statusLine(d, ok)).toBe('Netted \u00b7 MOD open');
    expect(queue([unmarkHandled(d, 'mod')], ok, today)).toHaveLength(1);
  });
  it('a stale copy keeps it waiting, and only a newer version brings it back', () => {
    const base = { ...acceptance().actions[0], revision: 1 }, d = markHandled({ ...acceptance(), actions: [base] }, 'mod', { at: at(0), by: 'me', note: 'Done' });
    for (const actions of permutations<ActionItem>([...d.actions, base])) expect(isWaiting(settle({ ...d, actions }).actions[0])).toBe(true);
    for (const actions of permutations<ActionItem>([...d.actions, base, { ...base, revision: 2, summary: 'Something new' }])) {
      expect(queue([{ ...d, actions }], ok, today).map(i => i.action.summary)).toEqual(['Something new']);
      expect(settle({ ...d, actions }).actions[0].respondedAt ?? null).toBeNull();
    }
  });
  it('settling twice changes nothing and keeps the flag', () => {
    const d = settle({ ...acceptance(), actions: [acceptance().actions[0], { ...acceptance().actions[0], dueAt: at(1) }] });
    expect(d.flags).toEqual([{ id: 'mod', source: 'mods', kind: 'mod', reason: 'conflictingRows' }]);
    expect(settle(d)).toEqual(d);
    expect(queue([d], ok, today)[0].flags).toHaveLength(1);
  });
});

describe('Due dates are calendar days', () => {
  // Clocks go forward Mar 14, 2027 (a 23 hour day) and back Nov 7, 2027 (a 25 hour day).
  it.each(['2027-03-13', '2027-03-14', '2027-03-15', '2027-11-06', '2027-11-07', '2027-11-08'])('around the clock change: %s', day => {
    for (const tz of [ET, 'America/Chicago', 'America/Los_Angeles']) {
      const due = dueFromDay(day, tz)!, start = startOfDay(due, tz);
      expect(urgency(due, start, tz)).toBe('today');
      expect(urgency(due, addDays(start, 1, tz), tz)).toBe('overdue');
      expect(urgency(due, addDays(start, -1, tz), tz)).toBe('soon');
      expect(urgency(due, addDays(start, -3, tz), tz)).toBe('later');
      expect(daysApart(addDays(start, -2, tz), due, tz)).toBe(2);
    }
  });
  it('no date is its own answer', () => {
    expect(dueFromDay(null)).toBeNull();
    expect(dueFromDay('soon')).toBeNull();
    expect(urgency(null, today)).toBe('none');
  });
});

describe('Questionnaire requests', () => {
  const note = (id = 'n', over: Partial<ActionItem> = {}): ActionItem => ({ id, kind: 'questionnaire', source: 'aws', openedAt: at(-2), dueAt: at(1), seenAt: at(0), summary: '', next: '', ...over });
  const deal = (over: Partial<Deal> = {}): Deal => ({ ...acceptance(), actions: [note()], credits: [], evidence: acceptance().evidence.slice(0, 2), ...over });
  const req = (over: Partial<QuestionnaireRequest> = {}): QuestionnaireRequest =>
    ({ id: 'r', noteId: 'n', agentId: 'me', writerId: 'W1', appNumber: 'APP-1', insured: 'Test Person', forms: ['Diabetic', 'blood pressure'], wording: 'explicit', origin: 'carrier', at: at(0), ...over });
  const reason = (r: QuestionnaireRequest, d = deal()) => { const v = reviewRequest(r, d, 'me', new Set()); return v.ok ? 'ok' : v.reason; };

  it('offers an explicit, matching, supported carrier request', () => {
    const v = reviewRequest(req(), deal(), 'me', new Set());
    expect(v.ok && v.forms).toEqual(['diabetic', 'bp']);
  });
  it.each<[string, Partial<QuestionnaireRequest>, string]>([
    ['another agent', { agentId: 'other' }, 'otherAgent'], ['another application', { appNumber: 'APP-9' }, 'wrongDeal'], ['another writer', { writerId: 'W9' }, 'wrongWriter'],
    ['no writer', { writerId: '' }, 'wrongWriter'], ['another insured', { insured: 'Someone Else' }, 'identity'], ['a run-together name', { insured: 'TestPerson' }, 'identity'],
    ['another note', { noteId: 'n9' }, 'noteClosed'], ['unclear wording', { wording: 'unclear' }, 'unclear'], ['a Spotter idea', { origin: 'spotter' }, 'unclear'],
    ['an unknown form', { forms: ['Aviation'] }, 'unsupported'], ['no form', { forms: [] }, 'unsupported'], ['one known and one unknown form', { forms: ['Drug', 'Aviation'] }, 'unsupported'],
  ])('holds a request with %s', (_n, over, want) => { expect(reason(req(over))).toBe(want); });
  it('a request under deal A for deal B is held on A, even though B matches', () => {
    const b = deal({ id: 'b', appNumber: 'APP-2', insured: 'Other Person' });
    const a = deal({ requests: [req({ appNumber: 'APP-2', insured: 'Other Person' })] });
    const v = reviewAll([a, b], 'me').get(requestKey('a', 'r'))!;
    expect(!v.ok && v.reason).toBe('wrongDeal');
    expect(openTicket([a, b], 'a', 'n', 'me')).toBeNull();
    expect(openTicket([a, b], 'b', 'n', 'me')).toBeNull();
  });
  it('needs that exact note open on this deal, from AWS, and undisputed', () => {
    expect(reason(req(), deal({ actions: [note('n', { clearedAt: at(0) }), note()] }))).toBe('noteClosed');
    expect(reason(req(), deal({ actions: [note('n', { kind: 'mod', source: 'mods' })] }))).toBe('noteClosed');
    expect(reason(req(), deal({ actions: [note('n', { handled: { at: at(0), by: 'me', note: 'x', revision: null } })] }))).toBe('noteClosed');
    expect(reason(req(), deal({ actions: [note(), note('n', { dueAt: at(2) })] }))).toBe('noteConflict');
    expect(reason(req(), deal({ writerId: null }))).toBe('wrongWriter');
  });
  it('only full form names count, never a word inside a phrase', () => {
    for (const w of ['joint application', 'joint', 'call back', 'back date the application', 'heart of the matter', 'child rider', 'drug store receipt', 'medical', 'no blood pressure form needed']) expect([w, formFor(w)]).toEqual([w, null]);
    expect(['Hypertension', 'Back / joint', 'BACK/JOINT questionnaire', ' High  blood pressure ', 'Drug form', 'Tumor'].map(formFor)).toEqual(['bp', 'back', 'back', 'bp', 'drug', 'cancer']);
  });
  it('the form list matches the forms Dispatch has, with no name used twice', () => {
    expect(FORMS.map(f => [f.id, f.title])).toEqual(QFORMS.map(f => [f.id, f.title]));
    for (const f of FORMS) for (const n of [f.title, ...f.names]) expect(formFor(n)).toBe(f.id);
  });
  it('holds a second request for the same form, and counts a repeated request once', () => {
    const d = deal({ actions: [note(), note('n2')], requests: [req({ id: 'r1', forms: ['Drug'] }), req({ id: 'r1', forms: ['Drug'] }), req({ id: 'r2', noteId: 'n2', forms: ['Drug'], at: at(1) })] });
    const v = reviewAll([d], 'me');
    expect(v.size).toBe(2);
    expect(v.get(requestKey('a', 'r1'))!.ok).toBe(true);
    expect(v.get(requestKey('a', 'r2'))).toMatchObject({ ok: false, reason: 'duplicate' });
    const twoReadings = deal({ requests: [req(), req({ forms: ['Drug'] })] });
    expect(reviewAll([twoReadings], 'me').get(requestKey('a', 'r'))).toMatchObject({ reason: 'noteConflict' });
  });
  it('clearing one note does not close a separate request', () => {
    const after = clearAction(deal({ actions: [note('n1'), note('n2', { dueAt: at(2) })] }), 'n1', at(0));
    expect(queue([after], ok, today).map(i => i.action.id)).toEqual(['n2']);
  });
  it('the ticket is frozen, and stops being good when anything it names changes', () => {
    const d = deal({ requests: [req()] }), t = openTicket([d], 'a', 'n', 'me')!;
    expect(t).toMatchObject({ appNumber: 'APP-1', policyNumber: '0012345', insured: 'Test Person', writerId: 'W1', forms: ['diabetic', 'bp'], requestIds: ['r'] });
    expect(() => { (t as { insured: string }).insured = 'x'; }).toThrow(TypeError);
    expect(() => { (t.forms as string[]).push('drug'); }).toThrow(TypeError);
    expect(ticketStillGood(t, [d], 'me')).toBe(true);
    for (const now of [{ ...d, insured: 'New Name' }, { ...d, agentId: 'other' }, { ...d, writerId: 'W2' }, { ...d, policyNumber: '12345' }, clearAction(d, 'n', at(0)), { ...d, requests: [req({ forms: ['Drug'] })] }, { ...d, actions: [note('n', { revision: 2 })] }])
      expect(ticketStillGood(t, [now], 'me')).toBe(false);
  });
});
