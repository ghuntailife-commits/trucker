// Codex's second review of #75 (D1 to D5, 2026-12-24). Made-up rows only. Work must never go to the wrong deal or vanish.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clearAction, isWaiting, markHandled, markResponded, openTicket, requestMark, reviewAll, settle, ticketStillGood, unmarkHandled, type ActionItem, type Deal, type QuestionnaireRequest, type SourceCheck } from '../src/production/deals';
import { buildDesk, productionSummary, type Desk } from '../src/production/desk';
import { emptyBoard, receive, type CarrierOutcome, type ModBoard, type ModRow, type PolicyLink } from '../src/production/modWorkflow';
import { startOfDay, zoned } from '../src/rules/time';

const TZ = 'America/New_York', HOUR = 3_600_000, NOW = zoned(2026, 12, 24, 15, 0, TZ);
const link: PolicyLink = { fictional: true, accountId: 'acct', carrier: 'Sample Life', agentId: 'me', writerId: 'W1', clientId: 'c1', insuredId: 'i1', insured: 'Test Person', applicationId: 'APP-1', policyNumber: '0012345' };
const deal = (over: Partial<Deal> = {}): Deal => ({ id: 'D1', agentId: 'me', accountId: 'acct', writerId: 'W1', insured: 'Test Person', contactId: 'c1', appNumber: 'APP-1', policyNumber: '0012345', plan: 'WL', alp: 1200, alpType: 'Standard', evidence: [], actions: [], requests: [], credits: [], ...over });
const row = (over: Partial<ModRow> = {}): ModRow => ({ fictional: true, type: 'row', accountId: 'acct', writerId: 'W1', policyNumber: '0012345', insured: 'Test Person', modId: 'M1', revision: 1, issuedAt: NOW - 72 * HOUR, seenAt: NOW - 48 * HOUR, status: 'Assigned', need: 'note', rt99Offered: false, amountDueCents: null, completeBy: '2026-12-24', summary: 'Answer the MOD', exposure: null, ...over });
const outcome = (over: Partial<CarrierOutcome> = {}): CarrierOutcome => ({ fictional: true, type: 'outcome', kind: 'cleared', accountId: 'acct', writerId: 'W1', policyNumber: '0012345', insured: 'Test Person', modId: 'M1', revision: 1, effectiveAt: NOW - HOUR, evidenceRef: 'made up', seenAt: NOW - HOUR, ...over });
const board = (...xs: (ModRow | CarrierOutcome)[]): ModBoard => xs.reduce(receive, emptyBoard('me', [link]));
const plainMod = (over: Partial<ActionItem> = {}): ActionItem => ({ id: 'M1', kind: 'mod', source: 'mods', openedAt: NOW - 72 * HOUR, dueAt: zoned(2026, 12, 24, 12, 0, TZ), seenAt: NOW - 24 * HOUR, summary: 'Answer the MOD', next: 'Answer it', revision: 1, ...over });
const note = (over: Partial<ActionItem> = {}): ActionItem => ({ id: 'N1', kind: 'questionnaire', source: 'aws', openedAt: NOW - 48 * HOUR, dueAt: NOW + 24 * HOUR, seenAt: NOW - HOUR, summary: 'Forms', next: 'Review questionnaire', ...over });
const req = (over: Partial<QuestionnaireRequest> = {}): QuestionnaireRequest => ({ id: 'r1', noteId: 'N1', agentId: 'me', writerId: 'W1', appNumber: 'APP-1', insured: 'Test Person', forms: ['Diabetic'], wording: 'explicit', origin: 'carrier', at: NOW - 5 * HOUR, ...over });
const good = (...ids: SourceCheck['source'][]): SourceCheck[] => ids.map(source => ({ source, checkedAt: NOW, state: 'ok' }));
const ALL = good('dispatch', 'aws', 'icm', 'mods', 'reports', 'arc');
const desk = (deals: Deal[], b: ModBoard = board(), sources = ALL): Desk => buildDesk({ deals, board: b, sources, agentId: 'me', now: NOW, startOfToday: startOfDay(NOW, TZ), tz: TZ });
const mods = (d: Desk) => d.queue.filter(i => i.action.kind === 'mod').map(i => `${i.deal.id}|${i.action.id}`);

describe('D1: a MOD that fits two deals goes to neither', () => {
  const two = [deal(), deal({ id: 'D2', contactId: 'c2' })];
  it.each([['in order', two], ['reversed', [...two].reverse()]])('is held for review (%s)', (_n, deals) => {
    const d = desk(deals, board(row()));
    expect(mods(d)).toEqual([]);
    expect([d.mods.get('D1'), d.mods.get('D2')]).toEqual([[], []]);
    expect(d.checks).toHaveLength(1);
    expect(d.checks[0]).toMatchObject({ modId: 'M1', deal: null, title: 'MOD M1 fits more than one deal' });
    expect(d.checks[0].detail).toContain('Dec 24');
  });
  it('the held MOD keeps Today from saying all clear, and the link opens it', () => {
    expect(productionSummary(desk(two, board(row())))).toMatchObject({ state: 'unsure', checks: 1, target: { filter: 'check' } });
  });
  it('one exact match still works, and so do two deals that differ', () => {
    expect(mods(desk([deal()], board(row())))).toEqual(['D1|M1']);
    expect(mods(desk([deal(), deal({ id: 'D2', appNumber: 'APP-2' })], board(row())))).toEqual(['D1|M1']);
  });
});

describe('D2: a stale board copy never undoes a clearance on the deal', () => {
  const cleared = (over: Partial<ActionItem> = {}) => deal({ actions: [plainMod({ clearedAt: NOW - 2 * HOUR, ...over })] });
  it('stays cleared, and shows a check', () => {
    const d = desk([cleared()], board(row()));
    expect(mods(d)).toEqual([]);
    expect(d.deals[0].actions).toHaveLength(1);
    expect(d.deals[0].actions[0].clearedAt).toBe(NOW - 2 * HOUR);
    expect(d.checks.map(c => [c.deal?.id, c.modId])).toEqual([['D1', 'M1']]);
    expect(d.mods.get('D1')![0].entry.stage).toBe('cleared');
  });
  it('also when the copy was read later, or the clearance has no version', () => {
    expect(mods(desk([cleared()], board(row({ seenAt: NOW }))))).toEqual([]);
    expect(mods(desk([cleared({ revision: null })], board(row())))).toEqual([]);
  });
  it('a later carrier decision, or a version already open when it cleared, still counts as open', () => {
    expect(mods(desk([cleared()], board(row(), outcome({ kind: 'denied', effectiveAt: NOW - HOUR }))))).toEqual(['D1|M1']);
    expect(mods(desk([cleared()], board(row(), row({ revision: 2, issuedAt: NOW - 3 * HOUR }))))).toEqual(['D1|M1']);
  });
  it('a version issued after the clearance is a check, not a silent reopening', () => {
    const d = desk([cleared()], board(row(), row({ revision: 2, issuedAt: NOW - HOUR })));
    expect(mods(d)).toEqual([]);
    expect(d.checks).toHaveLength(1);
  });
  it('the other way round: the board cleared version 1 and the deal lists version 2', () => {
    const d = desk([deal({ actions: [plainMod({ revision: 2, openedAt: NOW })] })], board(row(), outcome()));
    expect(d.checks.map(c => c.modId)).toEqual(['M1']);
  });
  it('two open copies that disagree keep the earlier deadline and say so', () => {
    const d = desk([deal({ actions: [plainMod()] })], board(row({ completeBy: '2026-12-30' })));
    expect(d.queue[0]).toMatchObject({ urgency: 'today', flags: [{ reason: 'conflictingRows' }] });
    expect(desk([deal({ actions: [plainMod()] })], board(row())).queue[0].flags).toEqual([]);
  });
  it('both cleared is simply cleared', () => {
    const d = desk([cleared()], board(row(), outcome()));
    expect([mods(d), d.checks]).toEqual([[], []]);
  });
});

describe('D3: a source that was never handed over is not a good check', () => {
  it.each([['MODS left out', good('aws')], ['AWS left out', good('mods')], ['no sources at all', []]])('%s', (_n, sources) => {
    const d = desk([], board(), sources), s = productionSummary(d);
    expect(s.state).toBe('unsure');
    expect(s.behind.length).toBeGreaterThan(0);
    expect(s.behind.every(b => b.health === 'never')).toBe(true);
    expect(d.sources.find(x => x.source === s.behind[0].source)?.health).toBe('never');
  });
  it('one bad reading is enough when a source is listed twice', () => {
    expect(productionSummary(desk([], board(), [...ALL, { source: 'mods', checkedAt: null, state: 'login' }])).state).toBe('unsure');
  });
  it('is clear only when AWS and MODS were both read', () => { expect(productionSummary(desk([], board(), good('aws', 'mods'))).state).toBe('clear'); });
});

describe('D4: a change to one item never touches another with the same number', () => {
  const both = () => deal({ actions: [note({ id: 'X' }), plainMod({ id: 'X' })] }), h = { at: NOW, by: 'me', note: 'Answered' };
  const kinds = (d: Deal, f: (a: ActionItem) => unknown) => settle(d).actions.filter(f).map(a => a.kind);
  it('handled, prepared, cleared and undo reach only the named item', () => {
    const aws = { id: 'X', source: 'aws', kind: 'questionnaire' } as const;
    expect(kinds(markHandled(both(), aws, h), isWaiting)).toEqual(['questionnaire']);
    expect(desk([markHandled(both(), aws, h)]).waiting.map(i => i.action.kind)).toEqual(['questionnaire']);
    expect(kinds(markResponded(both(), aws, NOW), a => a.respondedAt)).toEqual(['questionnaire']);
    expect(kinds(clearAction(both(), aws, NOW), a => a.clearedAt)).toEqual(['questionnaire']);
    const all = markHandled(markHandled(both(), aws, h), { id: 'X', source: 'mods', kind: 'mod' }, h);
    expect(kinds(unmarkHandled(all, aws), isWaiting)).toEqual(['mod']);
  });
  it('a bare number that fits two items changes nothing', () => {
    for (const f of [(d: Deal) => markHandled(d, 'X', h), (d: Deal) => clearAction(d, 'X', NOW), (d: Deal) => markResponded(d, 'X', NOW)]) expect(f(both())).toEqual(both());
    expect(kinds(markHandled(deal({ actions: [note({ id: 'X' }), note({ id: 'X' })] }), 'X', h), isWaiting)).toEqual(['questionnaire']);
  });
  it('a disagreement on one is not shown on the other, and does not hold its questionnaire', () => {
    const d = desk([deal({ actions: [note({ id: 'X' }), plainMod({ id: 'X' }), plainMod({ id: 'X', dueAt: NOW + 72 * HOUR })], requests: [req({ noteId: 'X' })] })]);
    expect(d.queue.map(i => [i.action.kind, i.flags.length])).toEqual([['mod', 1], ['questionnaire', 0]]);
    expect([...d.reviews.values()][0].ok).toBe(true);
  });
});

describe('D5: a request added after the ticket opened is never lost', () => {
  const before = deal({ actions: [note()], requests: [req()] }), extra = req({ id: 'r2', forms: ['Aviation'], at: NOW - HOUR });
  const after = { ...before, requests: [req(), extra] }, ticket = openTicket([before], 'D1', 'N1', 'me')!, h = { at: NOW, by: 'me', note: 'Answered' };
  it('the open ticket has to be looked at again', () => {
    expect(ticketStillGood(ticket, [before], 'me')).toBe(true);
    for (const x of [extra, { ...extra, forms: ['Drug'] }, { ...extra, wording: 'unclear' as const, forms: [] }, { ...extra, insured: 'Someone Else' }]) expect(ticketStillGood(ticket, [{ ...before, requests: [req(), x] }], 'me')).toBe(false);
    expect(ticketStillGood(ticket, [{ ...before, requests: [req(), req({ id: 's', origin: 'spotter', forms: ['Habits'] }), req()] }], 'me')).toBe(true);
  });
  it('a new ticket names what it leaves out', () => {
    const t = openTicket([after], 'D1', 'N1', 'me')!;
    expect(t).toMatchObject({ forms: ['diabetic'], requestIds: ['r1'], leftOut: [requestMark(extra)] });
    expect(ticketStillGood(t, [after], 'me')).toBe(true);
  });
  it.each([['with the ticket\u2019s own requests', { ...h, requests: ticket.requests }], ['with none named', h]])('finishing it keeps the held request in the queue (%s)', (_n, handled) => {
    const done = markHandled(after, note(), handled), d = desk([done]);
    expect(d.queue.map(i => i.action.id)).toEqual(['N1']);
    expect(d.waiting).toEqual([]);
    const v = reviewAll([done], 'me');
    expect(v.get('D1|r1')).toMatchObject({ ok: false, reason: 'noteClosed' });
    expect(v.get('D1|r2')).toMatchObject({ ok: false, reason: 'unsupported' });
  });
  it('a request that shows up after the note was finished brings it back, and can be answered', () => {
    const done = markHandled(before, note(), { ...h, requests: ticket.requests });
    expect(desk([done]).waiting.map(i => i.action.id)).toEqual(['N1']);
    const late = { ...done, requests: [...done.requests, req({ id: 'r3', forms: ['Drug'] })] };
    expect(desk([late]).queue.map(i => i.action.id)).toEqual(['N1']);
    expect(openTicket([late], 'D1', 'N1', 'me')).toMatchObject({ forms: ['drug'], requestIds: ['r3'], leftOut: [] });
  });
  it('once the rest is recorded too, the note waits for AWS', () => {
    const part = markHandled(after, note(), { ...h, requests: ticket.requests });
    expect(desk([markHandled(part, note(), { ...h, requests: [requestMark(extra)] })]).waiting.map(i => i.action.id)).toEqual(['N1']);
  });
});

describe('the C.O.D. draft', () => {
  it('never starts with a claim about a call nobody recorded', () => { expect(readFileSync('app/ui/productionMod.tsx', 'utf8')).not.toMatch(/client was called|accepts the terms/i); });
});
