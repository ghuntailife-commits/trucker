import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { keepOptOut, optedOut, optOutNumbers, optOutsFrom, type Row } from '../src/optout/optOut';
import { addOptOuts, blockedAmong, isOptedOut, OPTOUT_KEY, rebuildOptOuts, recheckOptOuts } from '../src/optout/server';
import { startFresh } from '../src/library/carry';
import { mergeReturns, type LibraryState } from '../src/library/library';
import { restWhy } from '../src/library/resting';
import { TAGS } from '../src/rules/tags';
import type { Contact, LogEvent } from '../src/rules/types';

// Made-up people and numbers.
const A = '3055550101', B = '3055550102', C = '3055550103';
const who = (o: Partial<Contact> = {}) => ({ id: 'c1', list: 'Florida', tag: '', dials: 1, first: 'Avery', last: 'Lane', phone: A, backup: '', notes: 'n', company: '', city: '', state: 'FL', job: '',
  linkedin: '', zone: '', status: '', callAt: null, lastDialed: 1, newNumberMark: null, callbackTries: 0, noShowTries: 0, swapMemo: null, seq: 1, ...o }) as Contact;
const dnc = (o: Partial<Contact> = {}) => who({ tag: TAGS.dnc, ...o });
const DAY = 86_400_000;

describe('an opt-out outlives changes to the contact', () => {
  it('covers the main and backup numbers', () => expect([...optOutNumbers([dnc({ backup: `(305) 555-0102` })])]).toEqual([A, B]));
  it('stays when the status is changed by hand or by another result', () => {
    for (const tag of ['', TAGS.callback, TAGS.scheduled, TAGS.sold]) {
      const c = keepOptOut(dnc(), who({ tag }), 7);
      expect([c.tag, optedOut(c), [...optOutNumbers([c])]]).toEqual([tag, true, [A]]);
    }
  });
  it('stays when the number is replaced or removed, for the old number and the new one', () => {
    const c = keepOptOut(dnc({ backup: B }), dnc({ phone: C, backup: '' }), 7);
    expect([...optOutNumbers([c])].sort()).toEqual([A, B, C]);
    const later = keepOptOut(c, { ...c, phone: '', tag: '' }, 9);
    expect([later.optOut!.at, [...optOutNumbers([later])].sort()]).toEqual([7, [A, B, C]]);
  });
  it('an Undo of the slip takes it back, because the contact is restored as it was', () => expect(optedOut(who())).toBe(false));
  it('leaves everyone else alone', () => { const c = who({ tag: TAGS.callback }); expect(keepOptOut(who(), c, 1)).toBe(c); expect(keepOptOut(undefined, c, 1)).toBe(c); });
  it('moves with the contact to another agent, and to the library as a DNC check', () => {
    const c = keepOptOut(dnc({ dials: 4 }), who({ dials: 4 }), 7);
    expect(optedOut(startFresh(c))).toBe(true);
    expect(restWhy({ ...c, lastDialed: 1 }, 30 * DAY)).toBe('dnc');
    const m = mergeReturns({ contacts: [], handouts: [] } as unknown as LibraryState, [{ contact: c, byName: 'A', at: 5, reason: 'x' }], () => 'l1');
    expect(m.state.contacts[0].dncCheck).toBe(true);
  });
});

const tagged = (tag: string, at: number, o: Partial<LogEvent> = {}) => ({ at, contactId: 'gone', kind: 'Tag', tag, phone: A, ...o }) as LogEvent;
const row = (key: string, part: string, value: unknown): Row => ({ key, part, value });
const lib = (o: object) => row('dispatch-library-v1', 'c:', [{ id: 'l1', phone: A, backup: '', ...o }]);
const off = (...rows: Row[]) => [...optOutsFrom(rows).keys()].sort();

describe('who is on Do Not Call across the team', () => {
  it('another agent’s contact, whole or in slices', () => {
    expect(off(row('dispatch-agent-a', 'c:Florida', [dnc()]), row('dispatch-agent-b', 'c:POS~~1/2', [dnc({ phone: B })]))).toEqual([A, B]);
  });
  it('a result on a contact that has left the list, unless a later result replaced it', () => {
    expect(off(row('dispatch-agent-a', 'l:2026-12', [tagged(TAGS.dnc, 5)]))).toEqual([A]);
    expect(off(row('dispatch-agent-a', 'l:2026-12', [tagged(TAGS.dnc, 5), tagged(TAGS.callback, 6)]))).toEqual([]);
  });
  it('the library’s DNC check, and its older contacts from before the check existed', () => {
    expect(off(lib({ dncCheck: true }))).toEqual([A]);
    expect(off(lib({ history: { tag: TAGS.dnc, returnedAt: 9 } }))).toEqual([A]);
  });
  it('a contact George cleared in the library is off, unless something else still holds the number', () => {
    const cleared = lib({ dncCheck: false, history: { tag: TAGS.dnc, returnedAt: 9 } }), log = row('dispatch-agent-a', 'l:2026-12', [tagged(TAGS.dnc, 5)]);
    expect(off(cleared, log)).toEqual([]);
    expect(off(cleared, log, row('dispatch-agent-b', 'c:Florida', [dnc()]))).toEqual([A]);
    expect(off(cleared, row('dispatch-agent-a', 'l:2026-12', [tagged(TAGS.dnc, 12)]))).toEqual([A]);   // asked again after
  });
  it('not a mark an import copied from somewhere else, and not Impact’s DO NOT CALL', () => {
    expect(off(row('dispatch-agent-a', 'c:POS', [who({ pos: { policies: [], stop: [A], gone: [B] } as Contact['pos'] })]))).toEqual([]);
  });
});

/** The few database calls the server file makes, over a plain array. */
function fake(rows: { key: string; part: string; owner?: string; value: unknown }[]) {
  const db = { from: () => {
    let list = () => rows, act: (() => void) | null = null;
    const only = (f: (r: typeof rows[number]) => boolean) => { const was = list; list = () => was().filter(f); return q; };
    const q = {
      select: () => q, order: () => q,
      eq: (k: 'key' | 'part', v: string) => only(r => r[k] === v), neq: (k: 'key' | 'part', v: string) => only(r => r[k] !== v),
      in: (k: 'key' | 'part', v: string[]) => only(r => v.includes(r[k])),
      or: () => only(r => r.key.startsWith('dispatch-agent-') || r.key === 'dispatch-library-v1'),
      range: (a: number, b: number) => { const was = list; list = () => was().slice(a, b + 1); return q; },
      maybeSingle: async () => ({ data: list()[0] ?? null, error: null }),
      delete: () => { act = () => { const out = new Set(list()); rows.splice(0, rows.length, ...rows.filter(r => !out.has(r))); }; return q; },
      upsert: (x: typeof rows | typeof rows[number], o: { ignoreDuplicates?: boolean }) => { act = () => { for (const r of [x].flat()) { const i = rows.findIndex(y => y.key === r.key && y.part === r.part); if (i < 0) rows.push(r); else if (!o.ignoreDuplicates) rows[i] = r; } }; return q; },
      then: (ok: (v: unknown) => unknown) => { act?.(); return Promise.resolve({ data: act ? null : list(), error: null }).then(ok); },
    };
    return q;
  } };
  return { db: db as unknown as SupabaseClient, rows };
}

describe('the server’s check', () => {
  const seed = () => fake([{ key: 'dispatch-agent-a', part: 'c:Florida', value: [dnc()] }, { key: 'dispatch-agent-a', part: 'rest', value: { order: [] } }, { key: 'dispatch-agent-b', part: 'c:Florida', value: [who({ id: 'x', phone: B })] }]);
  it('fills itself the first time, then says only which numbers are blocked', async () => {
    const { db, rows } = seed();
    expect(await blockedAmong(db, ['(305) 555-0101', B, 'built', ''])).toEqual([A]);
    expect(await isOptedOut(db, `+1${A}`)).toBe(true);
    expect(await isOptedOut(db, B)).toBe(false);
    const kept = rows.filter(r => r.key === OPTOUT_KEY);
    expect(kept.map(r => r.part).sort()).toEqual([A, 'building', 'built']);
    expect(kept.every(r => r.owner === 'george')).toBe(true);
    expect(JSON.stringify(kept)).not.toMatch(/Avery|Lane/);
  });
  it('only one request fills it; an import that arrives meanwhile is told to try again', async () => {
    const other = seed(); other.rows.push({ key: OPTOUT_KEY, part: 'building', value: { at: Date.now() } });
    await expect(blockedAmong(other.db, [A])).rejects.toThrow(/being prepared/);
  });
  it('a number marked now is blocked for every agent at once', async () => {
    const { db } = seed();
    await blockedAmong(db, []);
    await addOptOuts(db, [C], 'b');
    expect(await isOptedOut(db, C)).toBe(true);
  });
  it('asking again never frees a number something still holds', async () => {
    const { db, rows } = seed();
    await blockedAmong(db, []); await addOptOuts(db, [C], 'b');
    expect(await recheckOptOuts(db, [A, C])).toEqual([A]);
    expect([await isOptedOut(db, A), await isOptedOut(db, C)]).toEqual([true, false]);
    expect(rows.some(r => r.key === 'dispatch-agent-a')).toBe(true);
  });
  it('the nightly match drops what no list holds any more, but not a number marked while it ran', async () => {
    const { db, rows } = seed();
    await addOptOuts(db, [B], 'b', 1); await addOptOuts(db, [C], 'b', 10 * DAY);
    expect(await rebuildOptOuts(db, rows as Row[], 10 * DAY)).toEqual({ numbers: 1, dropped: 1 });
    expect([await isOptedOut(db, A), await isOptedOut(db, B), await isOptedOut(db, C)]).toEqual([true, false, true]);
  });
});
