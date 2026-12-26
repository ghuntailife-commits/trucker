import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkText, claimText, onceParts, SAME_TEXT_MS, SENT_KEY } from '../src/optout/textGate';
import { OPTOUT_KEY } from '../src/optout/server';

type Row = Record<string, unknown>;
/** Just enough of Supabase for these checks: kv with a unique (key, part), and quo_events. Fictional numbers only. */
function fakeDb(o: { kv?: Row[]; events?: Row[]; broken?: string[]; slow?: boolean } = {}) {
  const tables: Record<string, Row[]> = { kv: [...(o.kv ?? [])], quo_events: [...(o.events ?? [])] };
  const sent: string[] = [];
  const db = {
    from(t: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let op: 'select' | 'insert' | 'update' | 'delete' = 'select', payload: Row = {}, single = false;
      const run = async () => {
        if (o.slow) await new Promise(r => setTimeout(r, 50));
        if (o.broken?.includes(t)) return { data: null, error: { message: 'offline' } };
        const rows = tables[t], hit = rows.filter(r => filters.every(f => f(r)));
        if (op === 'insert') {
          if (rows.some(r => r.key === payload.key && r.part === payload.part)) return { data: null, error: { message: 'duplicate', code: '23505' } };
          rows.push({ ...payload }); sent.push(String(payload.part)); return { data: null, error: null };
        }
        if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return { data: null, error: null }; }
        if (op === 'delete') { tables[t] = rows.filter(r => !hit.includes(r)); return { data: null, error: null }; }
        return { data: single ? hit[0] ?? null : hit, error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q,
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
const text = (type: string, body: string, at: string) => ({ type, at, phone: `+1${NUM}`, payload: { text: body, body } });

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

describe('the same text is never delivered twice', () => {
  const now = 1_800_000_000_000;
  it('a second claim for the same words to the same number loses', async () => {
    const f = fakeDb();
    const a = await claimText(f.db, 'ann', { to: NUM, words: 'See you at 7' }, now);
    const b = await claimText(f.db, 'ann', { to: `+1${NUM}`, words: ' See you at 7 ' }, now + 1000);
    expect(a.ok).toBe(true);
    expect(b).toMatchObject({ ok: false, dup: true });
    expect(f.sent).toHaveLength(1);
  });
  it('catches a repeat that falls just over the window line', async () => {
    const f = fakeDb(), edge = Math.ceil(now / SAME_TEXT_MS) * SAME_TEXT_MS - 1000;
    const a = await claimText(f.db, 'ann', { to: NUM, words: 'Hi' }, edge);
    expect(a.ok).toBe(true);
    if (a.ok) await a.done('m1');
    expect(await claimText(f.db, 'ann', { to: NUM, words: 'Hi' }, edge + 2000)).toEqual({ ok: false, dup: true, id: 'm1' });
  });
  it('a failed send gives the claim back so Try again works', async () => {
    const f = fakeDb();
    const a = await claimText(f.db, 'ann', { to: NUM, words: 'Hi' }, now);
    if (a.ok) await a.undo();
    expect((await claimText(f.db, 'ann', { to: NUM, words: 'Hi' }, now + 5)).ok).toBe(true);
  });
  it('different words, numbers or agents are different texts; the same words later are a new text', async () => {
    const f = fakeDb();
    for (const [who, to, w, t] of [['ann', NUM, 'Hi', now], ['ann', NUM, 'Hello', now], ['ann', '5550100124', 'Hi', now], ['bo', NUM, 'Hi', now], ['ann', NUM, 'Hi', now + 3 * SAME_TEXT_MS]] as const)
      expect((await claimText(f.db, who, { to, words: w }, t)).ok).toBe(true);
  });
  it('a keyed send (a reminder) is claimed by its key alone, forever', async () => {
    const f = fakeDb();
    expect((await claimText(f.db, 'ann', { key: 'reminder:ann:c1:1h', to: NUM, words: 'a' }, now)).ok).toBe(true);
    expect(await claimText(f.db, 'ann', { key: 'reminder:ann:c1:1h', to: NUM, words: 'b' }, now + 5 * SAME_TEXT_MS)).toMatchObject({ ok: false, dup: true });
    expect(onceParts('ann', { key: 'k', to: NUM, words: 'x' }).also).toEqual([]);
  });
  it('holds when the claim can\'t be read', async () => {
    const f = fakeDb({ broken: ['kv'] });
    expect(await claimText(f.db, 'ann', { to: NUM, words: 'Hi' }, now)).toMatchObject({ ok: false, dup: false });
  });
  it('keeps only the number and time, never the words', async () => {
    const f = fakeDb();
    await claimText(f.db, 'ann', { to: NUM, words: 'Private words' }, now);
    expect(JSON.stringify(f.tables.kv.filter(r => r.key === SENT_KEY))).not.toContain('Private');
  });
});
