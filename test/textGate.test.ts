import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkText, claimText, oncePart, pruneClaims, SAME_TEXT_MS, SENT_KEY } from '../src/optout/textGate';
import { OPTOUT_KEY } from '../src/optout/server';

type Row = Record<string, unknown>;
/** Just enough of Supabase for these checks: kv with a unique (key, part), and quo_events. Fictional numbers only. */
function fakeDb(o: { kv?: Row[]; events?: Row[]; broken?: string[]; slow?: boolean } = {}) {
  const tables: Record<string, Row[]> = { kv: [...(o.kv ?? [])], quo_events: [...(o.events ?? [])] };
  const sent: string[] = [];
  const db = {
    from(t: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let op: 'select' | 'insert' | 'update' | 'delete' = 'select', payload: Row = {}, single = false, page: [number, number] | null = null;
      const run = async () => {
        if (o.slow) await new Promise(r => setTimeout(r, 50));
        if (o.broken?.includes(t)) return { data: null, error: { message: 'offline' } };
        const rows = tables[t], hit = rows.filter(r => filters.every(f => f(r)));
        if (op === 'insert') {
          if (rows.some(r => r.key === payload.key && r.part === payload.part)) return { data: null, error: { message: 'duplicate', code: '23505' } };
          rows.push({ ...payload }); sent.push(String(payload.part)); return { data: null, error: null };
        }
        if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return { data: hit.map(r => ({ part: r.part })), error: null }; }
        if (op === 'delete') { tables[t] = rows.filter(r => !hit.includes(r)); return { data: null, error: null }; }
        const list = t === 'quo_events' ? [...hit].sort((a, b) => String(b.at).localeCompare(String(a.at))) : hit;
        return { data: single ? (hit[0] ? { ...hit[0] } : null) : page ? list.slice(page[0], page[1] + 1) : list, error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q, range: (a: number, b: number) => { page = [a, b]; return q; },
        eq: (k: string, v: unknown) => { filters.push(r => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { filters.push(r => v.includes(r[k])); return q; },
        lt: (k: string, v: string) => { filters.push(r => String(r[k]) < v); return q; },
        insert: (p: Row) => { op = 'insert'; payload = p; return q; },
        update: (p: Row) => { op = 'update'; payload = p; return q; },
        delete: () => { op = 'delete'; return q; },
        maybeSingle: () => { single = true; return run(); },
        then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => run().then(ok, no),
      };
      return q;
    },
  };
  return { db: db as unknown as SupabaseClient, tables, sent };
}

const BUILT = { key: OPTOUT_KEY, part: 'built', value: { at: 1 } };
const NUM = '5550100123';
const text = (type: string, body: string, at: string) => ({ type, at, phone: `+1${NUM}`, payload: { text: body, body, data: { object: { createdAt: at } } } });

describe('a text is checked right before it goes (George D7)', () => {
  it('goes when the list is complete and the number is not on it', async () => {
    expect(await checkText(fakeDb({ kv: [BUILT] }).db, NUM)).toBe('ok');
  });
  it('is refused when the number is on Do Not Call', async () => {
    expect(await checkText(fakeDb({ kv: [BUILT, { key: OPTOUT_KEY, part: NUM, value: { by: 'a' } }] }).db, `(555) 010-0123`)).toBe('blocked');
  });
  it('is held when the list is not built, broken, or slow', async () => {
    expect(await checkText(fakeDb({ kv: [] }).db, NUM)).toBe('unknown');
    expect(await checkText(fakeDb({ kv: [BUILT], broken: ['kv'] }).db, NUM)).toBe('unknown');
    expect(await checkText(fakeDb({ kv: [BUILT], slow: true }).db, NUM, 10)).toBe('unknown');
  });
  it('is held when the texts can\'t be read to look for STOP', async () => {
    expect(await checkText(fakeDb({ kv: [BUILT], broken: ['quo_events'] }).db, NUM)).toBe('unknown');
  });
  it('is refused after STOP, and allowed again after START', async () => {
    const stop = [text('message.received', 'STOP', '2026-12-20T10:00:00Z'), text('message.sent', 'Hi', '2026-12-19T10:00:00Z')];
    expect(await checkText(fakeDb({ kv: [BUILT], events: stop }).db, NUM)).toBe('stop');
    expect(await checkText(fakeDb({ kv: [BUILT], events: [...stop, text('message.received', 'START', '2026-12-21T10:00:00Z')] }).db, NUM)).toBe('ok');
  });
  it('a short or missing number is held, never sent', async () => {
    expect(await checkText(fakeDb({ kv: [BUILT] }).db, '555')).toBe('unknown');
  });
});

describe('a STOP is never missed', () => {
  const at = (i: number) => new Date(Date.UTC(2026, 11, 20) + i * 2000).toISOString();
  const later = (n: number) => Array.from({ length: n }, (_, i) => text('message.received', 'hello', at(i + 1)));
  const check = (events: Row[]) => checkText(fakeDb({ kv: [BUILT], events }).db, NUM);
  it('counts however many ordinary replies came after it', async () => {
    for (const n of [25, 60, 1200]) expect(await check([text('message.received', 'STOP', at(0)), ...later(n)])).toBe('stop');
  });
  it('START after it allows texts again, a later STOP blocks again, a tie blocks', async () => {
    const s = text('message.received', 'STOP', at(0)), go = text('message.received', 'START', at(1));
    expect(await check([s, go, ...later(40).slice(1)])).toBe('ok');
    expect(await check([s, go, text('message.received', 'Stop.', at(2))])).toBe('stop');
    expect(await check([text('message.received', 'START', at(0)), s])).toBe('stop');
  });
  it('is read in both shapes Quo sends', async () => {
    const row = (data: object) => ({ type: 'message.received', at: at(0), phone: NUM, payload: { data } });
    expect(await check([row({ object: { body: 'STOP' } })])).toBe('stop');
    expect(await check([row({ resource: { text: 'STOP' }, context: {} })])).toBe('stop');
    expect(await check([row({ resource: { content: 'unsubscribe' } })])).toBe('stop');
  });
  it('our own words are not theirs', async () => { expect(await check([text('message.sent', 'STOP', at(0))])).toBe('ok'); });
});

describe('the same text is never delivered twice', () => {
  const now = Math.ceil(1_800_000_000_000 / SAME_TEXT_MS) * SAME_TEXT_MS;
  const hi = { to: NUM, words: 'Hi' };
  it('a second claim for the same words to the same number loses', async () => {
    const f = fakeDb();
    expect((await claimText(f.db, 'ann', { to: NUM, words: 'See you at 7' }, now)).ok).toBe(true);
    expect(await claimText(f.db, 'ann', { to: `+1${NUM}`, words: ' See you at 7 ' }, now + 1000)).toMatchObject({ ok: false, dup: true });
    expect(f.sent).toHaveLength(1);
  });
  it('two at the same moment on either side of a 10-minute line: one wins', async () => {
    for (const [a, b] of [[-1, 1], [1, -1], [0, 0]]) {
      const f = fakeDb({ slow: true });
      const r = await Promise.all([claimText(f.db, 'ann', hi, now + a), claimText(f.db, 'ann', hi, now + b)]);
      expect(r.filter(x => x.ok)).toHaveLength(1);
    }
  });
  it('after 10 minutes it is a new text, and only one of two takes it', async () => {
    const f = fakeDb({ slow: true });
    const first = await claimText(f.db, 'ann', hi, now); if (first.ok) await first.done('m1');
    expect(await claimText(f.db, 'ann', hi, now + SAME_TEXT_MS - 1)).toEqual({ ok: false, dup: true, state: 'sent', id: 'm1' });
    const r = await Promise.all([1, 2, 3].map(i => claimText(f.db, 'ann', hi, now + SAME_TEXT_MS + i)));
    expect(r.filter(x => x.ok)).toHaveLength(1);
  });
  it('a refused send gives the claim back so Try again works', async () => {
    const f = fakeDb(), a = await claimText(f.db, 'ann', hi, now);
    if (a.ok) await a.undo();
    expect((await claimText(f.db, 'ann', hi, now + 5)).ok).toBe(true);
  });
  it('an old send that finishes late never touches the claim taken after it', async () => {
    const f = fakeDb(), old = await claimText(f.db, 'ann', hi, now), t = now + SAME_TEXT_MS + 1;
    expect((await claimText(f.db, 'ann', hi, t)).ok).toBe(true);
    if (old.ok) { await old.undo(); await old.done('late'); }
    expect(await claimText(f.db, 'ann', hi, t + 5)).toEqual({ ok: false, dup: true, state: 'unsure', id: undefined });
  });
  it('one still on its way, or never confirmed, is not called sent', async () => {
    const f = fakeDb(), a = await claimText(f.db, 'ann', hi, now);
    expect(await claimText(f.db, 'ann', hi, now + 1)).toMatchObject({ dup: true, state: 'unsure' });
    if (a.ok) await a.unsure();
    expect(await claimText(f.db, 'ann', hi, now + 2)).toMatchObject({ dup: true, state: 'unsure' });
  });
  it('different words, numbers or agents are different texts', async () => {
    const f = fakeDb();
    for (const [who, to, words] of [['ann', NUM, 'Hi'], ['ann', NUM, 'Hello'], ['ann', '5550100124', 'Hi'], ['bo', NUM, 'Hi']])
      expect((await claimText(f.db, who, { to, words }, now)).ok).toBe(true);
  });
  it('a keyed send (a reminder) is claimed by its key alone, with no 10-minute limit', async () => {
    const f = fakeDb(), key = 'reminder:ann:c1:1h';
    expect((await claimText(f.db, 'ann', { key, to: NUM, words: 'a' }, now)).ok).toBe(true);
    await pruneClaims(f.db, now + 2 * 86_400_000);
    expect(await claimText(f.db, 'ann', { key, to: NUM, words: 'b' }, now + 5 * SAME_TEXT_MS)).toMatchObject({ ok: false, dup: true });
    expect(oncePart('ann', { key, to: NUM, words: 'a' })).toBe(oncePart('ann', { key, to: '5', words: 'b' }));
  });
  it('holds when the claim can\'t be saved', async () => {
    expect(await claimText(fakeDb({ broken: ['kv'] }).db, 'ann', hi, now)).toMatchObject({ ok: false, dup: false });
  });
  it('keeps only the number and time, never the words', async () => {
    const f = fakeDb();
    await claimText(f.db, 'ann', { to: NUM, words: 'Private words' }, now);
    expect(JSON.stringify(f.tables.kv.filter(r => r.key === SENT_KEY))).not.toContain('Private');
  });
});
