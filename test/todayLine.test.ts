// The dialing line moved out of app/page.tsx (src/today/line.ts). Checks it against the memo as it was on main
// f3740d8, copied verbatim below as the reference, plus the rules spelled out case by case. Made-up contacts only.
import { describe, it, expect } from 'vitest';
import { dialLine, priorityDue, type LineRow } from '../src/today/line';
import { buildToday, type TodayRow } from '../src/rules/today';
import { tagKind, TAGS } from '../src/rules/tags';
import { V27_CONFIG as V27 } from '../src/rules/config';
import { contact, et, MIN } from './helpers';

/** app/page.tsx `line` memo body at f3740d8, unchanged apart from taking its inputs as arguments. */
function referenceLine(d: { today: TodayRow[]; queue: TodayRow[]; now: number }, rows: TodayRow[], sortState: unknown, filter: string,
  anchorIds: string[] | null, anchorAt: number) {
  const refPriorityDue = (row: { done: boolean; category: number; why: string }) => !row.done && row.category === 1 && /^(Callback|Follow-up|No-show)/.test(row.why);
  const open = new Map(d.today.filter(r => !r.done).map(r => [r.contact.id, r]));
  const view = sortState || filter !== 'All' ? rows.filter(r => !r.done) : d.queue;
  let out = view as LineRow[];
  if (anchorIds) {
    const down = anchorIds.map(id => open.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
    if (down.length) {
      const anchored = new Set(anchorIds);
      out = filter === 'Priority' ? [...down.filter(refPriorityDue), ...view.filter(r => !anchored.has(r.contact.id))] : down;
    }
  }
  const dueCb = d.queue.find(r => (filter !== 'Priority' || refPriorityDue(r)) && tagKind(r.contact.tag) === 'callback' && r.contact.callAt != null && r.contact.callAt <= d.now && (!anchorIds || r.contact.callAt > anchorAt));
  return dueCb ? [dueCb, ...out.filter(r => r.contact.id !== dueCb.contact.id)] : out;
}

const row = (id: string, o: Partial<LineRow> & { tag?: string; callAt?: number | null } = {}): TodayRow => ({
  contact: contact({ id, first: id, tag: o.tag ?? '', callAt: o.callAt ?? null }), why: o.why ?? 'Retry', done: o.done ?? false, nextAction: null, category: (o.category ?? 2) as 1 | 2 | 3,
});
const ids = (rs: readonly { contact: { id: string } }[]) => rs.map(r => r.contact.id);
const now = et(10, 14);

describe('dialLine rules', () => {
  const a = row('a'), b = row('b'), c = row('c'), done = row('done', { done: true });
  const today = [a, done, b, c], queue = [a, b, c];
  const base = { today, queue, rows: today, now, anchorIds: null, anchorAt: 0, sorted: false, filter: 'All' };
  it('rules order when nothing is picked, sorted or filtered', () => {
    expect(ids(dialLine(base))).toEqual(['a', 'b', 'c']);
  });
  it('screen order when sorted or on a tab, done rows left out', () => {
    expect(ids(dialLine({ ...base, rows: [c, done, a, b], sorted: true }))).toEqual(['c', 'a', 'b']);
    expect(ids(dialLine({ ...base, rows: [b], filter: 'Retry' }))).toEqual(['b']);
  });
  it('from the picked row down', () => {
    expect(ids(dialLine({ ...base, anchorIds: ['b', 'c'], anchorAt: now - MIN }))).toEqual(['b', 'c']);
    // anchored rows that are all done fall back to the view
    expect(ids(dialLine({ ...base, anchorIds: ['done'], anchorAt: now - MIN }))).toEqual(['a', 'b', 'c']);
  });
  it('a callback that comes due after the pick cuts in; one already due waits its turn', () => {
    const cbLate = row('cb', { tag: TAGS.callback, callAt: now - 5 * MIN, category: 1, why: 'Callback' });
    const q = [a, b, cbLate];
    expect(ids(dialLine({ ...base, today: q, queue: q, rows: q }))).toEqual(['cb', 'a', 'b']);
    expect(ids(dialLine({ ...base, today: q, queue: q, rows: q, anchorIds: ['b', 'cb'], anchorAt: now - 10 * MIN }))).toEqual(['cb', 'b']);
    expect(ids(dialLine({ ...base, today: q, queue: q, rows: q, anchorIds: ['b', 'cb'], anchorAt: now - 2 * MIN }))).toEqual(['b', 'cb']);
    // not due yet: no cut-in
    const cbSoon = row('soon', { tag: TAGS.callback, callAt: now + MIN, category: 1, why: 'Callback' });
    expect(ids(dialLine({ ...base, today: [a, cbSoon], queue: [a, cbSoon], rows: [a, cbSoon] }))).toEqual(['a', 'soon']);
  });
  it('Priority tab keeps picked priority rows first, then the rest of the tab', () => {
    const p1 = row('p1', { category: 1, why: 'Follow-up' }), p2 = row('p2', { category: 1, why: 'No-show' });
    const t = [a, p1, p2];
    expect(ids(dialLine({ ...base, today: t, queue: t, rows: [p1, p2], filter: 'Priority', anchorIds: ['p2', 'a'], anchorAt: now }))).toEqual(['p2', 'p1']);
    expect(priorityDue(p1)).toBe(true);
    expect(priorityDue(a)).toBe(false);
  });
  it('empty list', () => {
    expect(dialLine({ ...base, today: [], queue: [], rows: [] })).toEqual([]);
  });
  it('returns the same row objects (no copies)', () => {
    expect(dialLine(base)[0]).toBe(a);
  });
});

describe('dialLine matches the f3740d8 memo', () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  it('on random lists, tabs, sorts, anchors, callbacks and quiet hours', () => {
    let checked = 0;
    for (let run = 0; run < 400; run++) {
      const n = Math.floor(rnd() * 40);
      const t0 = et(10, 6 + Math.floor(rnd() * 16));
      const cs = Array.from({ length: n }, (_, i) => {
        const tag = pick(['', '', '', TAGS.callback, TAGS.noshow, TAGS.presented]);
        const dials = Math.floor(rnd() * 8);
        return contact({ id: `r${run}-${i}`, first: 'X' + i, list: pick(['Texas', 'Georgia']), tag, dials,
          lastDialed: dials ? et(1 + Math.floor(rnd() * 10), 8 + Math.floor(rnd() * 10)) : null,
          callAt: tag === TAGS.callback || rnd() < 0.2 ? t0 + Math.floor((rnd() - 0.6) * 240) * MIN : null,
          zone: pick(['ET', 'CT', 'MT', 'PT'] as const), state: pick(['TX', 'CA', 'GA']) });
      });
      const today = buildToday(cs, { now: t0, snap: et(10, 7), savedOrder: cs.filter(() => rnd() < 0.3).map(c => c.id) }, V27);
      // mark some rows done the way a pass does
      const rowsAll = today.map(r => (rnd() < 0.2 ? { ...r, done: true } : r));
      const queue = rowsAll.filter(r => !r.done);
      for (const filter of ['All', 'Priority', 'Retry', 'Callback', 'Fresh']) {
        const tab = filter === 'All' ? rowsAll : filter === 'Priority' ? rowsAll.filter(priorityDue) : rowsAll.filter(r => (filter === 'Retry' ? !/^(Callback|Fresh)/.test(r.why) : r.why.startsWith(filter)));
        for (const sortKey of [null, 'name', 'dials']) {
          const shown = sortKey ? [...tab].sort((x, y) => (sortKey === 'name' ? x.contact.first.localeCompare(y.contact.first) : x.contact.dials - y.contact.dials)) : tab;
          const at = shown.length ? Math.floor(rnd() * shown.length) : 0;
          for (const anchorIds of [null, shown.slice(at).map(r => r.contact.id), [...shown.slice(at).map(r => r.contact.id), 'gone']]) {
            const anchorAt = t0 - Math.floor(rnd() * 180) * MIN;
            const ref = referenceLine({ today: rowsAll, queue, now: t0 }, shown, sortKey ? { key: sortKey, dir: 1 } : null, filter, anchorIds, anchorAt);
            const got = dialLine({ today: rowsAll, queue, rows: shown, now: t0, anchorIds, anchorAt, sorted: !!sortKey, filter });
            expect(got.length).toBe(ref.length);
            got.forEach((r, i) => expect(r).toBe(ref[i]));
            checked++;
          }
        }
      }
    }
    expect(checked).toBe(400 * 5 * 3 * 3);
  }, 60_000);
});
