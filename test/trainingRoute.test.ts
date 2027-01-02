import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../app/api/training/route';
import { POST as AI } from '../app/api/training/ai/route';
import { etDay } from '../src/ai/spend';
import { ruleRound } from '../src/training/rules';
import { defaultSettings, type TrainRecord } from '../src/training/record';

type Row = { key: string; part: string; owner: string; value: unknown; updated_at: string };
const s = vi.hoisted(() => ({ me: { agentId: 'kyle', role: 'agent' } as { agentId: string; role: string } | { error: string }, rows: [] as Row[], race: 0, broken: false, create: vi.fn(), parse: vi.fn() }));
/** A small stand-in for the kv table: filters, one row or many, insert conflicts, and an update that only lands on the version it read. */
const from = () => {
  const f: [string, unknown][] = []; let op: 'select' | 'update' = 'select', put: Partial<Row> = {}, many: string[] | null = null;
  const hit = () => s.rows.filter(r => f.every(([k, v]) => r[k as keyof Row] === v) && (!many || many.includes(r.part)));
  const run = () => {
    if (s.broken) return { data: null, error: { message: 'down' } };
    if (op === 'update') {
      if (s.race > 0) { s.race--; for (const r of s.rows) r.updated_at += 'x'; }   // someone else wrote first
      const h = hit(); h.forEach(r => Object.assign(r, structuredClone(put))); return { data: h.map(r => ({ part: r.part })), error: null };
    }
    return { data: structuredClone(hit()), error: null };
  };
  const q = {
    select: () => q, eq: (k: string, v: unknown) => { f.push([k, v]); return q; }, in: (_k: string, v: string[]) => { many = v; return q; },
    update: (v: Partial<Row>) => { op = 'update'; put = v; return q; },
    insert: async (v: Row) => { if (s.broken) return { error: { message: 'down' } }; if (s.rows.some(r => r.key === v.key && r.part === v.part)) return { error: { code: '23505', message: 'dup' } }; s.rows.push(structuredClone(v)); return { error: null }; },
    maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error }; },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
};
vi.mock('../src/live/server', () => ({
  adminDb: () => ({ from }), whoIsCalling: async () => s.me,
  teamSettings: async () => ({ agents: [
    { id: 'george', role: 'admin', active: true }, { id: 'lee', role: 'lead', active: true }, { id: 'kyle', role: 'agent', active: true, leadId: 'lee' },
    { id: 'sam', role: 'agent', active: true, leadId: 'kyle' }, { id: 'ana', role: 'agent', active: true }, { id: 'gone', role: 'agent', active: false }] }),
}));
vi.mock('../src/ai/spend', async orig => ({ ...(await orig<typeof import('../src/ai/spend')>()), // one call either way: a grade asks for a fixed shape, the trucker's line doesn't
  aiClient: () => ({ messages: { create: (b: { output_config?: { format?: unknown } }) => (b.output_config?.format ? s.parse(b) : s.create(b)) } }) }));

const ask = async (fn: (r: Request) => Promise<Response>, body: unknown) => { const r = await fn(new NextRequest('https://x.invalid', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, j: await r.json() }; };
const as = (agentId: string, role: string) => { s.me = { agentId, role }; };
const record = (a: string) => s.rows.find(r => r.key === 'dispatch-training' && r.part === a)?.value as TrainRecord | undefined;
const usage = { input_tokens: 1000, output_tokens: 100 };
const spoken = (text: string, stop_reason = 'end_turn') => ({ model: 'claude-sonnet-5-5', usage, stop_reason, content: [{ type: 'text', text }] });
const graded = (x: unknown, stop_reason = 'end_turn') => spoken(JSON.stringify(x), stop_reason);
const CALL = { type: 'book', mood: 'busy', seed: 12, turns: [{ who: 'client', text: 'Hello?' }, { who: 'agent', text: 'Hi, this is Kyle.' }, { who: 'client', text: 'Busy.' }, { who: 'agent', text: 'Six or seven tonight?' }] };
const CARD = { score: 8, reached: true, opening: 7, listening: 8, objections: 8, next_step: 9, worked: 'w', fix: 'Slow down.', line: 'l' };

beforeEach(() => { s.rows = []; s.race = 0; s.broken = false; as('kyle', 'agent'); s.create.mockReset(); s.parse.mockReset(); process.env.ANTHROPIC_API_KEY = 'test'; });

describe('who may see and change what', () => {
  it('nobody gets in without a sign-in', async () => {
    s.me = { error: 'No sign-in was sent with the request.' };
    expect((await ask(POST, { action: 'me' })).status).toBe(401);
    expect((await ask(AI, { action: 'talk', ...CALL })).status).toBe(401);
  });
  it('an agent opens only their own, and has no team view', async () => {
    expect((await ask(POST, { action: 'me', agent: 'kyle' })).j.record.logs).toEqual([]);
    expect((await ask(POST, { action: 'me', agent: 'ana' })).status).toBe(403);
    expect((await ask(POST, { action: 'team' })).status).toBe(403);
    expect((await ask(POST, { action: 'settings', settings: {} })).status).toBe(403);
  });
  it('George sees everyone active, a manager everyone but George, a lead the people under them', async () => {
    const team = async () => (await ask(POST, { action: 'team' })).j.team.map((t: { row: { agent: string } }) => t.row.agent);
    as('george', 'admin'); expect(await team()).toEqual(['george', 'lee', 'kyle', 'sam', 'ana']);
    as('vic', 'manager'); expect(await team()).toEqual(['lee', 'kyle', 'sam', 'ana']);
    as('lee', 'lead'); expect(await team()).toEqual(['kyle', 'sam']);
    expect((await ask(POST, { action: 'me', agent: 'ana' })).status).toBe(403);
  });
  it('a lead can start and tick a path, but only George signs off, and nobody ticks their own', async () => {
    as('lee', 'lead');
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'tick', step: 'licensed' })).status).toBe(409);   // not started
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'start' })).status).toBe(200);
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'tick', step: 'licensed' })).status).toBe(200);
    expect(record('kyle')!.path!.done.licensed.by).toBe('lee');
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'tick', step: 'calls' })).status).toBe(409);      // practice step
    expect((await ask(POST, { action: 'path', agent: 'lee', do: 'start' })).status).toBe(403);
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'signoff' })).status).toBe(403);
    expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'constructor' })).status).toBe(400);
    as('kyle', 'agent'); expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'tick', step: 'shadow' })).status).toBe(403);
    as('george', 'admin'); expect((await ask(POST, { action: 'path', agent: 'kyle', do: 'signoff', note: 'ok' })).j.signoff).toMatchObject({ by: 'george', note: 'ok' });
  });
});

describe('saving practice', () => {
  it('marks the rule cards itself instead of taking a score', async () => {
    const q = ruleRound(77), right = q.map(x => x.lines.findIndex(l => l.ok)), log = { kind: 'rules', label: 'Round', score: 10, secs: 90 };
    await ask(POST, { action: 'log', log, seed: 77, picks: right });
    await ask(POST, { action: 'log', log, seed: 77, picks: right.map(i => (i + 1) % 3) });
    expect(record('kyle')!.logs.map(l => l.score)).toEqual([10, 0]);
    expect((await ask(POST, { action: 'log', log, seed: 77, picks: [1] })).status).toBe(400);
  });
  it('a score sent in for anything the AI grades is dropped', async () => {
    await ask(POST, { action: 'log', log: { kind: 'call', score: 10, secs: 5 } });
    await ask(POST, { action: 'log', log: { kind: 'eapp', score: 9, secs: 5 } });
    expect(record('kyle')!.logs.map(l => l.score)).toEqual([null, 9]);
    expect(s.rows.every(r => r.owner === 'george')).toBe(true);   // so an agent's own sign-in can't edit them
  });
  it('the same practice sent twice is kept once', async () => {
    const log = { kind: 'warmup', id: 'abc-12345678' };
    await ask(POST, { action: 'log', log }); await ask(POST, { action: 'log', log });
    await ask(POST, { action: 'log', log: { ...log, id: 'abc-87654321' } });
    expect(record('kyle')!.logs).toHaveLength(2);
  });
  it('a record, settings or limit someone added under their own name is ignored, then replaced', async () => {
    const own = (key: string, part: string, value: unknown) => s.rows.push({ key, part, owner: 'kyle', updated_at: '1', value });
    own('dispatch-training', 'kyle', { v: 1, logs: [], path: { startedAt: 1, by: 'george', done: {}, signoff: { at: 1, by: 'george', note: '' } } });
    own('dispatch-training-settings', 'all', { ...defaultSettings(), agentDaily: 1000, teamUsd: 200 });
    own('dispatch-training-use', '_team', { day: etDay(), n: 0, usd: -500 });
    const seen = (await ask(POST, { action: 'me' })).j;
    expect(seen.record.path).toBeNull(); expect(seen.settings.agentDaily).toBe(defaultSettings().agentDaily);
    as('george', 'admin');
    const all = (await ask(POST, { action: 'team' })).j;
    expect(all.team.find((t: { row: { agent: string } }) => t.row.agent === 'kyle').signoff).toBeFalsy(); expect(all.used.usd).toBe(0);
    await ask(POST, { action: 'settings', settings: defaultSettings() });
    as('kyle', 'agent'); s.create.mockResolvedValue(spoken('Yeah?'));
    await ask(POST, { action: 'log', log: { kind: 'warmup' } }); await ask(AI, { action: 'talk', ...CALL });
    expect(s.rows.every(r => r.owner === 'george')).toBe(true);
    expect(record('kyle')).toMatchObject({ path: null, logs: [{ kind: 'warmup' }] });
    expect(s.rows.find(r => r.part === '_team')!.value).toMatchObject({ usd: 0.003 });
  });
  it('two saves at once both land', async () => {
    await ask(POST, { action: 'log', log: { kind: 'warmup' } });
    s.race = 2;
    await ask(POST, { action: 'log', log: { kind: 'warmup' } });
    expect(record('kyle')!.logs).toHaveLength(2);
    s.race = 99;
    expect((await ask(POST, { action: 'log', log: { kind: 'warmup' } })).status).toBe(503);
  });
});

describe('the AI', () => {
  it('plays the trucker, counts the turn and its cost', async () => {
    s.create.mockResolvedValue(spoken('Six works. Bye. [HANGS UP]'));
    expect((await ask(AI, { action: 'talk', ...CALL })).j).toEqual({ text: 'Six works. Bye.', over: true });
    const use = (p: string) => s.rows.find(r => r.key === 'dispatch-training-use' && r.part === p)!.value;
    expect(use('kyle')).toMatchObject({ day: etDay(), n: 1 });
    expect(use('_team')).toMatchObject({ n: 1, usd: 0.003 });
    const sent = s.create.mock.calls[0][0];
    expect(sent.messages[0].role).toBe('user');
    expect(sent.messages.at(-1)).toEqual({ role: 'user', content: 'Six or seven tonight?' });
  });
  it('covers for a refusal or an empty line without ending the call', async () => {
    s.create.mockResolvedValueOnce(spoken('', 'refusal')).mockResolvedValueOnce(spoken('  '));
    for (let i = 0; i < 2; i++) expect((await ask(AI, { action: 'talk', ...CALL })).j).toMatchObject({ over: false, text: /cut out/ });
  });
  it('saves a call’s score, but not while looking at someone else’s Dispatch', async () => {
    s.parse.mockResolvedValue(graded({ ...CARD, score: 80 }));
    expect((await ask(AI, { action: 'score-call', agent: 'kyle', secs: 90, ...CALL })).j.card).toMatchObject({ score: 10, parts: { nextStep: 9 } });
    expect(record('kyle')!.logs[0]).toMatchObject({ kind: 'call', label: 'Booking call, busy', score: 10, fix: 'Slow down.', secs: 90 });
    as('george', 'admin');
    await ask(AI, { action: 'score-call', agent: 'kyle', ...CALL });
    expect(record('kyle')!.logs).toHaveLength(1);
    expect(record('george')).toBeUndefined();
  });
  it('a sprint is the average of every card reached, and the warm-up’s one card isn’t a sprint', async () => {
    s.parse.mockResolvedValue(graded({ fix: 'Ask a question.', answers: [{ n: 1, score: 8, note: 'n', better: 'b' }, { n: 2, score: 9, note: 'n', better: '' }] }));
    const said = [{ id: 'spouse', says: 'a', said: 'hello' }, { id: 'think', says: 'b', said: '' }];
    const r = (await ask(AI, { action: 'score-sprint', agent: 'kyle', said, secs: 60 })).j;
    expect(r).toMatchObject({ score: 4, cards: [{ score: 8 }, { score: 0 }] });
    expect(r.cards[1].better.length).toBeGreaterThan(10);   // falls back to the library's answer
    await ask(AI, { action: 'score-sprint', agent: 'kyle', said, warmup: true });
    expect(record('kyle')!.logs).toMatchObject([{ kind: 'sprint', score: 4, part: true }]);
  });
  it('a run-through counts as a full one only when most of it was said', async () => {
    s.parse.mockResolvedValue(graded({ score: 7, worked: '', fix: 'f', line: 'l', parts: [{ n: 1, score: 6, note: 'n' }] }));
    await ask(AI, { action: 'score-run', agent: 'kyle', mode: 'full', secs: 30, parts: [{ stage: 'Opening', said: 'hi', secs: 30 }] });
    expect(record('kyle')!.logs[0]).toMatchObject({ kind: 'run', score: 7, part: true });
  });
  it('stops at the daily limit, with room left to score the call in progress', async () => {
    s.rows.push({ key: 'dispatch-training-use', part: 'kyle', owner: 'george', updated_at: '1', value: { day: etDay(), n: defaultSettings().agentDaily } });
    s.parse.mockResolvedValue(graded(CARD));
    const no = await ask(AI, { action: 'talk', ...CALL });
    expect(no.status).toBe(429); expect(no.j.error).toMatch(/today’s AI practice limit \(150/);
    expect(s.create).not.toHaveBeenCalled();
    expect((await ask(AI, { action: 'score-call', ...CALL })).status).toBe(200);
  });
  it('stops at the team’s daily dollars, starts fresh the next day, and says no when it can’t check', async () => {
    const team: Row = { key: 'dispatch-training-use', part: '_team', owner: 'george', updated_at: '1', value: { day: etDay(), n: 5, usd: 10 } };
    s.rows.push(team); s.create.mockResolvedValue(spoken('Yeah?'));
    expect((await ask(AI, { action: 'talk', ...CALL })).j.error).toMatch(/budget/);
    team.value = { day: '2020-01-01', n: 5, usd: 10 };
    expect((await ask(AI, { action: 'talk', ...CALL })).status).toBe(200);
    s.broken = true; s.create.mockClear();
    expect((await ask(AI, { action: 'talk', ...CALL })).status).toBeGreaterThanOrEqual(429);
    expect(s.create).not.toHaveBeenCalled();
  });
  it('turns away empty or odd requests before spending anything', async () => {
    for (const b of [{ action: 'talk', type: 'nope', mood: 'busy' }, { action: 'score-call', ...CALL, turns: [] }, { action: 'score-sprint', said: [] }, { action: 'score-run', parts: [] }, { action: 'zzz' }, null]) expect((await ask(AI, b)).status).toBe(400);
    expect(s.rows).toEqual([]);
  });
  it('a bad answer or an outage is a plain sentence, and nothing is saved', async () => {
    s.parse.mockResolvedValueOnce(graded(null)).mockRejectedValueOnce(new Error('529 overloaded sk-secret'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await ask(AI, { action: 'score-call', ...CALL })).j.error).toMatch(/didn’t come back/);
    expect((await ask(AI, { action: 'score-call', ...CALL })).j.error).toBe('The practice AI didn’t answer. Try again in a minute.');
    expect(record('kyle')).toBeUndefined(); quiet.mockRestore();
  });
  it('an answer that never came gives the turn back, and one that was cut off still counts its cost', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), use = (p: string) => s.rows.find(r => r.key === 'dispatch-training-use' && r.part === p)?.value as { n: number; usd: number } | undefined;
    s.create.mockRejectedValue(new Error('down'));
    for (let i = 0; i < 3; i++) expect((await ask(AI, { action: 'talk', ...CALL })).status).toBe(502);
    expect(use('kyle')!.n).toBe(0); expect(use('_team')).toBeUndefined();
    s.parse.mockResolvedValue({ ...spoken('{"score": 8, "rea', 'max_tokens') });
    expect((await ask(AI, { action: 'score-call', ...CALL })).j.error).toMatch(/didn’t come back/);
    expect(use('kyle')!.n).toBe(0); expect(use('_team')!.usd).toBeGreaterThan(0); quiet.mockRestore();
  });
  it('scoring the same call again never counts it twice', async () => {
    s.parse.mockResolvedValue(graded(CARD));
    for (let i = 0; i < 2; i++) await ask(AI, { action: 'score-call', id: 'call-12345678', ...CALL });
    expect(record('kyle')!.logs).toHaveLength(1);
  });
});
