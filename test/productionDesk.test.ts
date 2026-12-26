// The joined queue, the sample behind the preview, and what Today and Home read from it.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { statusLine, type Deal, type SourceCheck } from '../src/production/deals';
import { buildDesk, caseHistory, filterFor, inFilter, monthTotal, productionSummary, targetFor, type Desk } from '../src/production/desk';
import { emptyBoard, modQueue, nextStep, receive, type CarrierOutcome, type ModBoard } from '../src/production/modWorkflow';
import { attachSampleLetters, sampleBoard, sampleDeals, sampleSources } from '../src/production/sample';
import { addDays, startOfDay, zoned } from '../src/rules/time';

const TZ = 'America/New_York';
const NOW = zoned(2026, 12, 24, 19, 30, TZ);
type Over = { now?: number; deals?: Deal[]; board?: ModBoard; sources?: SourceCheck[]; tz?: string };
const desk = (o: Over = {}): Desk => {
  const now = o.now ?? NOW, tz = o.tz ?? TZ, deals = o.deals ?? sampleDeals(now, 'me', tz);
  return buildDesk({ deals, board: o.board ?? sampleBoard(now, 'me', deals, tz), sources: o.sources ?? sampleSources(now, tz), agentId: 'me', now, startOfToday: startOfDay(now, tz), tz });
};
const outcome = (board: ModBoard, modId: string, over: Partial<CarrierOutcome> = {}): CarrierOutcome => {
  const c = board.cases.find(x => x.modId === modId)!;
  return { fictional: true, type: 'outcome', kind: 'cleared', accountId: c.link.accountId, writerId: c.link.writerId, policyNumber: c.link.policyNumber, insured: c.link.insured, modId, revision: 1, effectiveAt: NOW, evidenceRef: 'made up', seenAt: NOW, ...over };
};
const healthy = (now = NOW) => sampleSources(now, TZ).map(s => ({ ...s, state: 'ok' as const, checkedAt: now }));
const ids = (d: Desk) => d.queue.map(i => i.action.id);

describe('one queue', () => {
  it('has every open item once, and the MOD module agrees on the MODs', () => {
    const d = desk(), board = sampleBoard(NOW, 'me', sampleDeals(NOW, 'me', TZ), TZ), q = modQueue(board, NOW, '2026-12-26');
    expect(new Set(ids(d)).size).toBe(d.queue.length);
    expect(d.queue.filter(i => i.action.kind === 'mod').map(i => i.action.id).sort()).toEqual([...q.actions, ...q.undated].map(e => e.modId).sort());
    expect(d.queue[0].action.kind).toBe('conservation');
    expect(d.queue.some(i => i.deal.agentId !== 'me')).toBe(false);
    expect(d.rejected).toBe(1);
  });
  it('clearing one MOD leaves the other one on the same policy, with credit unchanged', () => {
    const deals = sampleDeals(NOW, 'me', TZ), board = sampleBoard(NOW, 'me', deals, TZ);
    const d = desk({ deals, board: receive(board, outcome(board, 'PV-M2201')) }), petty = d.deals.find(x => x.id === 'pv-petty')!;
    expect(ids(d)).not.toContain('PV-M2201');
    expect(ids(d)).toContain('PV-M2214');
    expect(statusLine(petty, d.sources)).toBe('Netted \u00b7 MOD open');
    expect(petty.credits).toEqual(deals.find(x => x.id === 'pv-petty')!.credits);
    const again = desk({ deals, board: receive(receive(board, outcome(board, 'PV-M2201')), { ...board.cases[0].rows[0], seenAt: NOW }) });
    expect(ids(again)).toEqual(ids(d));
  });
  it('a MOD only lands on a deal when account, writer, application, policy number and insured all match', () => {
    const deals = sampleDeals(NOW, 'me', TZ), board = sampleBoard(NOW, 'me', deals, TZ);
    for (const over of [{ accountId: 'x' }, { writerId: 'x' }, { appNumber: 'x' }, { policyNumber: '39877' }, { insured: 'Someone Else' }]) {
      const d = desk({ deals: deals.map(x => (x.id === 'pv-petty' ? { ...x, ...over } : x)), board });
      expect(ids(d).filter(x => x === 'PV-M2201')).toEqual([]);
      expect(d.checks.some(c => c.modId === 'PV-M2201')).toBe(true);
    }
    expect(desk({ deals, board: { ...board, agentId: 'other' } }).queue.some(i => i.action.kind === 'mod')).toBe(false);
  });
  it('surfaces what needs a look, without counting it as an action', () => {
    const d = desk();
    expect(d.checks.map(c => c.modId)).toEqual(['PV-M2188', 'PV-M2241']);
    expect(ids(d)).not.toContain('PV-M2188');
    expect(d.queue.find(i => i.deal.id === 'pv-haskins')!.flags).toHaveLength(1);
  });
  it('keeps the MOD and the ICM check, and undated work apart from dated', () => {
    const d = desk();
    expect(d.queue.filter(i => i.deal.id === 'pv-ashby').map(i => i.action.kind)).toEqual(['mod', 'icmCheck']);
    expect(d.undated.map(i => i.action.kind).sort()).toEqual(['icmCheck', 'icmCheck', 'uwFollowUp']);
    expect([...d.dated, ...d.undated]).toEqual(d.queue);
  });
  it('the reversal counts once and each ICM month has its own total', () => {
    const d = desk();
    expect(d.months.map(m => [m.month, m.net])).toEqual([['2026-12', -216], ['2026-11', 3396]]);
    expect(monthTotal(d.deals, '2026-11').net).toBe(3396);
    expect(statusLine(d.deals.find(x => x.id === 'pv-voss')!, d.sources)).toBe('Credit reversed \u00b7 MOD open');
  });
  it('every item belongs to a filter that lists it', () => {
    for (const i of desk().queue) expect(inFilter(filterFor(i))(i)).toBe(true);
  });
});

describe('the sample', () => {
  it('holds each questionnaire for the reason it was made to show', () => {
    expect(Object.fromEntries([...desk().reviews].map(([k, v]) => [k.split('|')[1], v.ok ? 'ok' : v.reason]))).toEqual({
      'pv-quint-r1': 'ok', 'pv-quint-r2': 'unclear', 'pv-haskins-r1': 'noteConflict', 'pv-oakes-r1': 'noteClosed', 'pv-oakes-r2': 'ok', 'pv-oakes-r3': 'duplicate', 'pv-moss-r1': 'identity', 'pv-tolliver-r1': 'unsupported' });
  });
  it('has a matching letter for every open MOD, and running it twice adds nothing', async () => {
    const deals = sampleDeals(NOW, 'me', TZ), b = await attachSampleLetters(sampleBoard(NOW, 'me', deals, TZ), NOW);
    for (const id of ['PV-M2201', 'PV-M2214', 'PV-M2230', 'PV-M2236', 'PV-M2190']) expect([id, b.cases.find(c => c.modId === id)!.letters.length]).toEqual([id, 1]);
    expect(await attachSampleLetters(b, NOW)).toEqual(b);
    expect(['PV-M2201', 'PV-M2230', 'PV-M2214', 'PV-M2236'].map(id => nextStep(b.cases.find(c => c.modId === id)!))).toEqual(['impactNote', 'arc', null, null]);
  });
  it('never says it saw something later than now, on any day or in any zone', () => {
    for (const tz of [TZ, 'America/Los_Angeles']) for (const now of [zoned(2026, 12, 25, 0, 5, tz), zoned(2027, 3, 14, 3, 5, tz), zoned(2027, 11, 7, 12, 0, tz), zoned(2027, 1, 1, 6, 0, tz)]) {
      const deals = sampleDeals(now, 'me', tz), d = desk({ now, tz, deals });
      expect(sampleSources(now, tz).every(s => (s.checkedAt ?? 0) <= now)).toBe(true);
      for (const x of deals) for (const e of [...x.evidence, ...x.actions, ...x.credits]) expect(e.seenAt).toBeLessThanOrEqual(now);
      expect([d.queue.filter(i => i.urgency === 'overdue').length, d.queue.filter(i => i.urgency === 'today').length]).toEqual([1, 1]);
    }
  });
  it('one timeline per case, with no repeats', async () => {
    const deals = sampleDeals(NOW, 'me', TZ), d = desk({ deals, board: await attachSampleLetters(sampleBoard(NOW, 'me', deals, TZ), NOW) });
    for (const x of d.deals) { const h = caseHistory(x, d.mods.get(x.id)!).map(r => `${r.at}|${r.text}`); expect(new Set(h).size).toBe(h.length); }
  });
});

describe('what Today and Home show', () => {
  const summary = (o: Over = {}) => productionSummary(desk(o));
  const none = (): Over => ({ deals: [], board: emptyBoard('me', []) });
  it('overdue and due today, with the next item and a link to the exact case', () => {
    const s = summary();
    expect(s).toMatchObject({ state: 'overdue', overdue: 1, dueToday: 1, title: '1 overdue, 1 due today', target: { filter: 'mods' } });
    expect(targetFor(s.next!)).toEqual({ filter: 'mods', dealId: 'pv-grane' });
    expect(targetFor(desk().queue.find(i => i.action.id === 'PV-M2214')!)).toEqual({ filter: 'mods', dealId: 'pv-petty', modId: 'PV-M2214' });
    expect(s.detail).toContain('MODS needs sign-in');
  });
  it('opens the whole queue when what is due is of more than one kind', () => {
    const deals = sampleDeals(NOW, 'me', TZ).map(d => (d.id === 'pv-quint' ? { ...d, actions: d.actions.map(a => ({ ...a, dueAt: NOW })) } : d));
    expect(summary({ deals }).target).toEqual({ filter: 'action' });
  });
  it('zero is only "nothing needs you" when AWS and MODS were read lately', () => {
    expect(summary({ ...none(), sources: healthy() })).toMatchObject({ state: 'clear', title: 'Nothing needs you', next: null, target: { filter: 'action' } });
    expect(summary(none())).toMatchObject({ state: 'unsure', title: 'Nothing open in what was last read' });
    expect(summary({ ...none(), sources: healthy(addDays(NOW, -2, TZ)) })).toMatchObject({ state: 'unsure', behind: [{ source: 'aws', health: 'stale' }, { source: 'mods', health: 'stale' }] });
  });
  it('says "nothing due today" when work is open later', () => {
    const deals = sampleDeals(NOW, 'me', TZ).filter(d => d.id === 'pv-quint');
    expect(summary({ deals, board: emptyBoard('me', []) })).toMatchObject({ state: 'later', title: 'Nothing due today. 1 item open', open: { actions: 1, policies: 1 } });
  });
  it('clearing the first MOD drops one from the count and keeps the second', () => {
    const deals = sampleDeals(NOW, 'me', TZ), board = sampleBoard(NOW, 'me', deals, TZ), before = summary({ deals, board });
    const after = summary({ deals, board: receive(board, outcome(board, 'PV-M2201')) });
    expect([after.openMods, after.dueToday]).toEqual([before.openMods - 1, 0]);
  });
});

describe('the preview stays on its own', () => {
  const files = [...readdirSync('src/production').filter(f => f.endsWith('.ts')).map(f => `src/production/${f}`), ...readdirSync('app/ui').filter(f => /^production.*\.tsx?$/.test(f)).map(f => `app/ui/${f}`)];
  it('imports no real questionnaire, signature, sending, storage or source code', () => {
    for (const f of files) {
      const imports = [...readFileSync(f, 'utf8').matchAll(/from '([^']+)'/g)].map(m => m[1]);
      for (const i of imports) expect([f, i, /^(react|\.\/(shared|production\w*(\.module\.css)?|deals|desk|modWorkflow|sample)|\.\.\/rules\/time|\.\.\/\.\.\/src\/(production\/\w+|rules\/time))$/.test(i)]).toEqual([f, i, true]);
    }
  });
  it('makes no request and touches no browser storage', () => {
    for (const f of files) expect([f, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|mailto:/.test(readFileSync(f, 'utf8'))]).toEqual([f, false]);
  });
});
