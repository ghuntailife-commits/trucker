import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { keepOptOut, optedOut, optedBy, optOutNote, optOutNumbers, optOutsFrom, undone, type Row } from '../src/optout/optOut';
import { addOptOuts, blockedAmong, checkCall, OPTOUT_KEY, LIFT_KEY, liftOptOut, prepare, rebuildOptOuts, recheckOptOuts, reviewOptOuts } from '../src/optout/server';
import { DNC_HOLD_MS, liftDnc, markDnc, mayLift, offEvent } from '../src/optout/mark';
import { dncFromLog } from '../src/pos/policy';
import { disposition } from '../src/rules/engine';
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

type Stored = { key: string; part: string; owner?: string; value: unknown };
/** The few database calls the server file makes, over a plain array. `trouble` answers a read or write with an error, or never. */
function fake(rows: Stored[]) {
  const hold = { trouble: (_what: 'read' | 'write') => null as null | 'error' | 'silent', onRead: () => {} };
  const db = { from: () => {
    let list = () => rows, act: (() => void) | null = null;
    const only = (f: (r: Stored) => boolean) => { const was = list; list = () => was().filter(f); return q; };
    const q = {
      select: () => q, order: () => q,
      eq: (k: 'key' | 'part', v: string) => only(r => r[k] === v), neq: (k: 'key' | 'part', v: string) => only(r => r[k] !== v),
      in: (k: 'key' | 'part', v: string[]) => only(r => v.includes(r[k])),
      or: () => only(r => /^dispatch-(agent|inbox|libreturn)-/.test(r.key) || r.key === 'dispatch-library-v1'),
      range: (a: number, b: number) => { const was = list; list = () => was().slice(a, b + 1); return q; },
      delete: () => { act = () => { const out = new Set(list()); rows.splice(0, rows.length, ...rows.filter(r => !out.has(r))); }; return q; },
      upsert: (x: Stored | Stored[], o: { ignoreDuplicates?: boolean }) => { act = () => { for (const r of [x].flat()) { const i = rows.findIndex(y => y.key === r.key && y.part === r.part); if (i < 0) rows.push(r); else if (!o.ignoreDuplicates) rows[i] = r; } }; return q; },
      then: (ok: (v: unknown) => unknown) => {
        const t = hold.trouble(act ? 'write' : 'read');
        if (t === 'silent') return new Promise(() => {});
        if (t === 'error') return Promise.resolve({ data: null, error: { message: 'database down' } }).then(ok);
        act?.(); const data = act ? null : list();
        if (!act) hold.onRead();
        return Promise.resolve({ data, error: null }).then(ok);
      },
    };
    return q;
  } };
  return { db: db as unknown as SupabaseClient, rows, hold };
}
const seed = () => fake([{ key: 'dispatch-agent-a', part: 'c:Florida', value: [dnc()] }, { key: 'dispatch-agent-a', part: 'rest', value: { order: [] } }, { key: 'dispatch-agent-b', part: 'c:Florida', value: [who({ id: 'x', phone: B })] }]);
const list = (rows: Stored[]) => rows.filter(r => r.key === OPTOUT_KEY).map(r => r.part).sort();

describe('before a call: only a clear yes', () => {
  it('first use: a number is not callable just because the list has not been made yet', async () => {
    const { db } = seed();
    expect([await checkCall(db, A), await checkCall(db, B)]).toEqual(['unknown', 'unknown']);
    await prepare(db);
    expect([await checkCall(db, `+1${A}`), await checkCall(db, B)]).toEqual(['blocked', 'ok']);
  });
  it('half made: a number already on it is blocked, the rest wait', async () => {
    const { db } = seed();
    await addOptOuts(db, [C], 'a');
    expect([await checkCall(db, C), await checkCall(db, B)]).toEqual(['blocked', 'unknown']);
  });
  it('a database that fails, or never answers, is not a yes', async () => {
    const { db, hold } = seed();
    await prepare(db);
    hold.trouble = () => 'error'; expect(await checkCall(db, B)).toBe('unknown');
    hold.trouble = () => 'silent'; expect(await checkCall(db, B, 20)).toBe('unknown');
    hold.trouble = () => null; expect(await checkCall(db, B)).toBe('ok');
  });
  it('a number it can’t read is not a yes', async () => { const { db } = seed(); await prepare(db); expect(await checkCall(db, '911')).toBe('unknown'); });
  it('the list is not ready until every saved list was read', async () => {
    const { db, rows, hold } = seed();
    let n = 0;
    // someone's list is saved while the lists are being read, each time
    hold.onRead = () => { if (n < 40) rows.push({ key: 'dispatch-agent-c', part: `c:New ${n++}`, value: [dnc({ id: `n${n}`, phone: C })] }); };
    await expect(prepare(db)).rejects.toThrow();
    expect(list(rows)).not.toContain('built'); expect(list(rows)).not.toContain('building');
    expect([await checkCall(db, B), await checkCall(db, A)]).toEqual(['unknown', 'blocked']);
    n = 99;
    await prepare(db);
    expect([await checkCall(db, B), await checkCall(db, C)]).toEqual(['ok', 'blocked']);
  });
  it('a database with no saved lists in it does not count as "nobody is on Do Not Call"', async () => {
    const { db, rows } = fake([]);
    await expect(prepare(db)).rejects.toThrow(/No saved lists/);
    expect([list(rows), await checkCall(db, B)]).toEqual([[], 'unknown']);
  });
  it('a write that fails leaves it unready, and the next try can finish it', async () => {
    const { db, hold } = seed();
    let writes = 0; hold.trouble = w => (w === 'write' && ++writes === 2 ? 'error' : null);
    await expect(prepare(db)).rejects.toThrow(/database down/);
    expect(await checkCall(db, B)).toBe('unknown');
    await prepare(db);
    expect(await checkCall(db, B)).toBe('ok');
  });
});

describe('the team’s list', () => {
  it('fills itself the first time an import asks, then says only which numbers are blocked', async () => {
    const { db, rows } = seed();
    expect(await blockedAmong(db, ['(305) 555-0101', B, 'built', ''])).toEqual([A]);
    const kept = rows.filter(r => r.key === OPTOUT_KEY);
    expect(kept.map(r => r.part).sort()).toEqual([A, 'building', 'built']);
    expect(kept.every(r => r.owner === 'george')).toBe(true);
    expect(JSON.stringify(kept)).not.toMatch(/Avery|Lane/);
  });
  it('only one request fills it; an import that arrives meanwhile is refused, not let through', async () => {
    const { db, rows } = seed(); rows.push({ key: OPTOUT_KEY, part: 'building', value: { at: Date.now() } });
    await expect(blockedAmong(db, [A])).rejects.toThrow(/being prepared/);
  });
  it('an import is refused when the database fails', async () => {
    const { db, hold } = seed(); await prepare(db);
    hold.trouble = () => 'error';
    await expect(blockedAmong(db, [B])).rejects.toThrow(/database down/);
  });
  it('a number marked now is blocked for every agent at once, and on every later import', async () => {
    const { db } = seed();
    await prepare(db); await addOptOuts(db, [C], 'b');
    expect(await checkCall(db, C)).toBe('blocked');
    for (let k = 0; k < 2; k++) expect(await blockedAmong(db, [B, C])).toEqual([C]);
  });
  it('a contact on its way to another agent or back to the library still counts', () => {
    expect(off(row('dispatch-inbox-b', 'all', { contacts: [dnc()], removed: [] }), row('dispatch-libreturn-a', 'all', { items: [{ contact: dnc({ phone: B }), at: 1 }] }))).toEqual([A, B]);
  });
  it('an edited number: the old and the new one are both blocked', async () => {
    const { db, rows } = seed();
    rows[0].value = [keepOptOut(dnc(), dnc({ phone: C }), 5)];
    await prepare(db);
    expect([await checkCall(db, A), await checkCall(db, C)]).toEqual(['blocked', 'blocked']);
  });
  it('a contact handed over, returned to the library, or deleted stays blocked after the nightly match', async () => {
    const { db, rows } = seed(); await prepare(db);
    const at = Date.now() + 5 * DAY, night = () => rebuildOptOuts(db, rows as Row[], at);
    rows[0].value = []; await night(); expect(await checkCall(db, A)).toBe('blocked');                        // deleted
    rows.push({ key: 'dispatch-agent-b', part: 'c:POS', value: [startFresh(dnc())] }); await night(); expect(await checkCall(db, A)).toBe('blocked');
    rows.pop(); rows.push({ key: 'dispatch-library-v1', part: 'c:', value: [{ id: 'l1', phone: A, dncCheck: true }] }); await night(); expect(await checkCall(db, A)).toBe('blocked');
  });
  it('the nightly match lifts only what George cleared in the library, never a mark made while it ran', async () => {
    const { db, rows } = seed();
    rows[0].value = [];
    rows.push({ key: 'dispatch-library-v1', part: 'c:', value: [{ id: 'l1', phone: A, dncCheck: false, history: { tag: TAGS.dnc, returnedAt: 9 } }, { id: 'l2', phone: C, dncCheck: false, history: { tag: TAGS.dnc, returnedAt: 9 } }] });
    await addOptOuts(db, [A, B], 'b', 1); await addOptOuts(db, [C], 'b', 10 * DAY);
    expect(await rebuildOptOuts(db, rows as Row[], 10 * DAY)).toEqual({ numbers: 0, dropped: 1, complete: true });
    expect([await checkCall(db, A), await checkCall(db, B), await checkCall(db, C)]).toEqual(['ok', 'blocked', 'blocked']);
  });
});

describe('taking a slip back', () => {
  const start = async () => { const x = seed(); await prepare(x.db); await addOptOuts(x.db, [C], 'b'); return x; };
  it('frees the agent’s own fresh mark, never a number something still holds', async () => {
    const { db } = await start();
    expect(await recheckOptOuts(db, [A, C], { by: 'b' })).toEqual([A]);
    expect([await checkCall(db, A), await checkCall(db, C)]).toEqual(['blocked', 'ok']);
  });
  it('not another agent’s mark, and not an old one', async () => {
    const { db } = await start();
    expect(await recheckOptOuts(db, [C], { by: 'a' })).toEqual([C]);
    expect(await recheckOptOuts(db, [C], { by: 'b' }, Date.now() + 2 * DAY)).toEqual([C]);
    expect(await checkCall(db, C)).toBe('blocked');
  });
  it('George’s Clear works on any mark nothing else holds', async () => { const { db } = await start(); expect(await recheckOptOuts(db, [A, C], { by: 'george', admin: true })).toEqual([A]); });
  it('the screen asks only for an Undo: a contact that was deleted, moved or renumbered frees nothing', () => {
    const before = optedBy([dnc({ backup: B })]);
    expect(undone(before, [who({ backup: B })])).toEqual([A, B]);
    expect(undone(before, [])).toEqual([]);
    expect(undone(before, [keepOptOut(dnc({ backup: B }), who({ phone: C }), 1)])).toEqual([]);
    expect(undone(before, [who({ backup: B }), dnc({ id: 'c2', phone: B })])).toEqual([A]);
  });
});

it('the agent is told why every number is blocked', () => {
  expect(optOutNote(dnc({ backup: B }))).toMatch(/doesn’t say which number was meant, so every number here is blocked/);
  expect(optOutNote(dnc())).not.toMatch(/every number/);
});

// George 2027-01-01: three days to fix a mistaken mark; after that, and for anyone else's mark, only George.
describe('taking a contact off Do Not Call', () => {
  const T = 1_800_000_000_000, TZ = 'America/New_York';
  const booked = who({ tag: TAGS.scheduled, callAt: T + DAY, backup: B, notes: 'Wife is Ann' });
  const marked = (by = 'a', at = T) => { const x = disposition(booked, TAGS.dnc, at).contact; return markDnc(booked, keepOptOut(booked, x, at), at, by); };
  const world = (c: Contact, by = 'a', more: Stored[] = []) => fake([
    { key: 'dispatch-agent-a', part: 'c:Florida', value: [c] }, { key: 'dispatch-agent-a', part: 'rest', value: {} },
    { key: 'dispatch-agent-a', part: 'l:2027-01', value: [tagged(TAGS.dnc, T, { contactId: 'c1' })] },
    { key: OPTOUT_KEY, part: 'built', value: { at: T } as never }, ...[A, B].map(part => ({ key: OPTOUT_KEY, part, value: { at: T, by } as never })), ...more]);
  const o = { agent: 'a', contactId: 'c1', reason: 'Wrong key' }, me = { by: 'a', byName: 'Avery', admin: false }, boss = { by: 'george', byName: 'George', admin: true };

  it('stays with the agent for 3 days, then goes to the library', () => {
    expect(restWhy(marked(), T + DNC_HOLD_MS - 1)).toBeNull();
    expect(restWhy({ ...marked(), lastDialed: T }, T + DNC_HOLD_MS)).toBe('dnc');
  });
  it('brings back the result, the appointment and every note, and says who did it', () => {
    const c = liftDnc(marked(), { at: T + 5, tz: TZ, byName: 'Avery', reason: 'Wrong | key' });
    expect([c.tag, c.callAt, c.phone, c.backup, optedOut(c), c.dncMark]).toEqual([TAGS.scheduled, T + DAY, A, B, false, undefined]);
    expect(c.notes).toContain('Wife is Ann'); expect(c.notes).toContain('by Avery: Wrong / key');
  });
  it('the marker for 3 days, George any time, nobody else', () => {
    expect([mayLift(marked(), { id: 'a', admin: false }, T + 1), mayLift(marked(), { id: 'a', admin: false }, T + DNC_HOLD_MS), mayLift(marked(), { id: 'b', admin: false }, T + 1), mayLift(dnc(), { id: 'a', admin: false }, T), mayLift(dnc(), { id: 'g', admin: true }, T)])
      .toEqual([true, false, false, false, true]);
  });
  it('the server frees both numbers, and the nightly check does not put them back from the old saved copy', async () => {
    const { db, rows } = world(marked());
    expect(await liftOptOut(db, o, me, T + 60_000)).toEqual({ still: [] });
    expect([await checkCall(db, A), await checkCall(db, B)]).toEqual(['ok', 'ok']);
    await rebuildOptOuts(db, rows as Row[], T + DAY);
    expect(list(rows)).toEqual(['built']);
    expect((rows.find(r => r.key === LIFT_KEY)!.value as { reason: string }).reason).toBe('Wrong key');
  });
  it('marked again later: blocked again', async () => {
    const { db, rows } = world(marked());
    await liftOptOut(db, o, me, T + 60_000);
    (rows[0] as { value: unknown }).value = [marked('a', T + 120_000)];
    await rebuildOptOuts(db, rows as Row[], T + DAY);
    expect(await checkCall(db, A)).toBe('blocked');
  });
  it('someone else’s mark, or one over 3 days old, is refused and nothing is freed', async () => {
    for (const [c, at] of [[marked('b'), T + 1], [marked(), T + DNC_HOLD_MS], [dnc(), T + 1]] as const) {
      const { db, rows } = world(c);
      expect(await liftOptOut(db, o, me, at)).toMatchObject({ status: 403 });
      expect([list(rows).length, rows.some(r => r.key === LIFT_KEY)]).toEqual([3, false]);
    }
  });
  it('a number another contact has on Do Not Call stays blocked, for George too', async () => {
    const { db } = world(marked(), 'a', [{ key: 'dispatch-agent-b', part: 'c:Texas', value: [dnc({ id: 'z', phone: B })] }, { key: 'dispatch-agent-b', part: 'rest', value: {} }]);
    expect(await liftOptOut(db, o, boss, T + 60_000)).toEqual({ still: [B] });
    expect([await checkCall(db, A), await checkCall(db, B)]).toEqual(['ok', 'blocked']);
  });
  it('George clears an old Hardcard mark, and sees what is held and what was lifted', async () => {
    const { db } = world(dnc({ list: 'Hardcards' }), 'library');
    expect((await reviewOptOuts(db, ['a', 'b'])).held.map(h => [h.agent, h.contact.id])).toEqual([['a', 'c1']]);
    await liftOptOut(db, o, boss, T + 60_000);
    expect(await checkCall(db, A)).toBe('ok');
    const r = await reviewOptOuts(db, ['a', 'b']);
    expect([r.held.length, r.lifts.map(l => [l.byName, l.reason])]).toEqual([0, [['George', 'Wrong key']]]);
  });
  it('an import does not read the old history line as Do Not Call', () => {
    const log = [tagged(TAGS.dnc, T)], off = offEvent(who({ id: 'gone' }), T + 1);
    expect([dncFromLog(log, []), dncFromLog([...log, off], [])]).toEqual([[A], []]);
  });
});
