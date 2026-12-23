import { expect, test, vi } from 'vitest';
import { loadCoachCalls } from '../src/live/coachClient';
import { coachSums } from '../src/quo/coach';
import { emptyPlaybook, learnInput } from '../src/quo/playbook';
import { planBatch, completeFiling, relevantBook, type EventRow } from '../src/quo/learnBatch';
import { carryFilmNotes, type Film, type Moment } from '../src/coach/film';

const source = vi.hoisted(() => vi.fn());
vi.mock('../src/live/supabase', () => ({ db: source, LIVE: true }));
function mockReport(fail = false) {
  const eq = vi.fn().mockReturnThis();
  const q = { eq, from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(), range: (a: number,b: number) => ({
      error: a && fail ? { message: 'page failed' } : null, count: 10233,
      data: Array.from({ length: Math.min(b+1,10233)-a }, (_,i) => ({ id: String(i+a),
        at: '2026-12-22', outcome: a+i<6946 ? 'Booked' : null })) }) };
  source.mockReturnValue(q);
  return eq;
}
test('full rolling window including tied times and a partial final page', async () => {
  const eq = mockReport();
  const rows = await loadCoachCalls('agent', 0);
  expect(rows).toHaveLength(10233);
  expect(coachSums(rows).calls).toBe(6946);
  expect(eq.mock.calls.filter(([k]) => k === 'agent_id')).toHaveLength(11);
});
test('no partial totals on page failure', async () => {
  mockReport(true);
  await expect(loadCoachCalls(null, 0)).rejects.toThrow('page failed');
});
const cp = { stamp: '', installed: '', baseline: 0, offset: 0, withoutTags: 0, more: false };
const row: EventRow = { at: '2026-12-01', created_at: '2026-12-04T00:00:00.123456Z', type: 'call.transcript.completed',
  id: 'a', ai_tags: { outcome: 'Booked', opener: 'Hello', exchanges: [], objections: [], wentWell: '', tryNext: '' } };
test('same timestamp resumes with exact offset and untagged calls do not block', () => {
  const rows = [{ ...row, ai_tags: null }, ...Array.from({ length: 161 }, (_,i) => ({ ...row, id: String(i) }))];
  const first = planBatch(rows,cp);
  expect(first.checkpoint.offset).toBe(81);
  const second = planBatch(rows.slice(first.checkpoint.offset), first.checkpoint);
  const end = planBatch(rows.slice(second.checkpoint.offset),second.checkpoint);
  expect(end.calls.map(x=>x.id)).toEqual(['160']);
  expect(end.checkpoint).toMatchObject({ withoutTags: 1, offset: 162, more: false });
});
test('a Meet exchange stays intact at a batch boundary', () => {
  const meet = { ...row, type: 'meet.presentation', ai_tags: { ...row.ai_tags!, exchanges:
    Array(2).fill({ objection:'Timing', result:'saved', agentSaid:'Tomorrow', contactSaid:'Busy' }) } };
  expect(planBatch([row,meet], cp,2).used).toBe(1);
  const b = planBatch([meet],cp);
  expect(b.units).toBe(2);
  expect(b.calls[0].opener).toBe('');
  const input = learnInput(emptyPlaybook(),b.calls,[]);
  const file = (...ids:string[]) => completeFiling(input,{ openers:[], exchanges:ids.map(x => ({x})) });
  expect(file('x0')).toBe(false);
  expect(file('x0','x0','x1')).toBe(false);
  expect(file('x1','x0')).toBe(true);
});
test('full playbook retained while prompt favors matching lines', () => {
  const book = emptyPlaybook();
  book.openers = Array.from({ length: 200 }, (_,i) => ({ line: i === 199 ? 'Hello' : 'Different', id: String(i), tried:1, good:1, note:'' }));
  const short = relevantBook(book,planBatch([row],cp).calls);
  expect(short.openers[0].id).toBe('199');
  expect(short.openers.length).toBe(110);
  expect(book.openers.length).toBe(200);
});
const moment = (at:number): Moment => ({ at, title:'Opening', quote:'Hello', kind:'strong', stage:'Other', tip:'' });
const notes = [{ text:'Keep this', by:'coach', at:5 }];
const film: Film = { v:1, madeAt:1, seconds:100, moments:[moment(1),moment(2)], notes:{ 0:notes } };
test('notes follow reordered exact moments', () => {
  const result = carryFilmNotes(film,{ ...film, moments:[moment(2),moment(1)] });
  expect(result.notes).toEqual({ 1:notes });
});
test('omitted or ambiguous moments retain original notes across multiple reruns', () => {
  for (const moments of [[moment(3)], [moment(1),moment(1)]]) {
    const first = carryFilmNotes(film,{ ...film, moments });
    const second = carryFilmNotes(first,film);
    expect(second.notes).toEqual({});
    expect(second.earlier).toMatchObject([{ at:1, notes }]);
  }
});

import { reserve, settle, CAP, HOLD } from '../src/quo/learnBudget';
test('one shared limit, including the final affordable reservation', () => {
  expect(reserve(CAP-HOLD)).toBe(CAP);
  expect(reserve(CAP-HOLD+1)).toBeNull();
  expect(reserve(-1)).toBeNull();
  expect(reserve(NaN)).toBeNull();
  expect(settle(CAP)).toBe(CAP);
  expect(settle(CAP,{input_tokens:30000,output_tokens:4000})).toBe(CAP-HOLD+100000);
});
test('running many batches stops before overdraft even with timeouts', () => {
  let spent = 0;
  for(let i=0;i<500;i++) {
    const held = reserve(spent);
    if(held === null) break;
    expect(held).toBeLessThanOrEqual(CAP);
    spent = settle(held,i%10 ? {input_tokens:30000,output_tokens:4000} : undefined);
  }
  expect(reserve(spent)).toBeNull();
  expect(spent).toBeLessThanOrEqual(CAP);
});
