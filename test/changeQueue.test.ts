// How changes wait for the agent's own screen (George, 2026-12-26): nothing lost, nothing wiped, nothing called sent early.
import { describe, expect, it } from 'vitest';
import { nothing, readWaiting, send, sendLater, settle, type QueueStore, type Refused } from '../src/live/changeQueue';
import { unsaved } from '../src/live/kvStore';
import { ownerOf } from '../src/live/parts';
import { takeIn, took } from '../src/app-store/useDialer';
import { resultChanges, type ResultChange } from '../src/app-store/changes';
import type { Inbox } from '../src/app-store/inbox';
import type { SaleRecord } from '../src/rules/results';
import { contact } from './helpers';

type Row = Awaited<ReturnType<QueueStore['rows']>>[number];
type Saved = Parameters<typeof takeIn>[0];
/** A small database that can be told to fail, or to have someone write in between. */
function fake(box: Inbox | null = null) {
  let value = box, stamp = box ? 't0' : null, n = 0;
  const rows = new Map<string, Row>(), fail = new Set<keyof QueueStore>(), log: string[] = [];
  const hook: { beforeSwap?: () => void } = {};
  const may = (k: keyof QueueStore) => { log.push(k); if (fail.has(k)) throw new Error(`${k} failed`); };
  const q: QueueStore = {
    async inbox() { may('inbox'); return { value, stamp }; },
    async swapInbox(_a, v, s) { may('swapInbox'); const h = hook.beforeSwap; hook.beforeSwap = undefined; h?.(); if (s !== stamp) return false; value = v; stamp = `t${++n}`; return true; },
    async rows() { may('rows'); return [...rows.values()]; },
    async put(_a, rs) { may('put'); for (const r of rs) rows.set(r.id, r); },
    async drop(_a, ids) { may('drop'); for (const id of ids) rows.delete(id); },
    async refused() { return [...rows.values()].filter(r => r.refused).map(change => ({ agent: 'austin', change, why: change.refused! }) as Refused); },
  };
  return { q, rows, fail, log, hook, box: () => value, write: (v: Inbox) => { value = v; stamp = `t${++n}`; } };
}
const c = (id: string) => contact({ id });
const empty: Inbox = { contacts: [], removed: [] };
const sale = (alp = 1200): SaleRecord => ({ at: 1000, contactId: 'a', alpType: 'Trial', alp, monthly: 100, wholeLife: 1, adb: 0, email: '', note: '', calledInto: false });
const state = (sales: SaleRecord[] = [sale()]) => ({ v: 1, contacts: [], log: [], sales, noSales: [], snap: 0, savedOrder: [], savedAppts: [], skips: [], undo: [{ label: 'x' }], lastBackupTry: {} }) as unknown as Saved;
const change = (from: Saved, to: Saved): ResultChange[] => resultChanges(from, to);

describe('reading what is waiting', () => {
  it('a failed read is an error, never nothing', async () => {
    const f = fake({ ...empty, contacts: [c('1')] });
    f.fail.add('inbox');
    await expect(readWaiting('austin', f.q)).rejects.toThrow('inbox failed');
    f.fail.clear(); f.fail.add('rows');
    await expect(readWaiting('austin', f.q)).rejects.toThrow('rows failed');
    f.fail.clear();
    expect(nothing(await readWaiting('austin', f.q))).toBe(false);
  });
  it('is kept under the agent’s own name, apart from the inbox older screens read', () => {
    expect(ownerOf('dispatch-changes-austin')).toBe('austin');
  });
});

describe('sending', () => {
  it('keeps trying, says so once, and only calls it sent when it is stored', async () => {
    const f = fake(), told: (string | undefined)[] = [];
    f.fail.add('put');
    sendLater('austin', empty, change(state(), state([sale(1500)])), e => { told.push(e); }, f.q, 5);
    await new Promise(r => setTimeout(r, 40));
    expect(told).toEqual(['put failed']);
    expect(f.rows.size).toBe(0);
    expect(unsaved()).toBe(true);        // leaving the page warns
    f.fail.clear();
    await new Promise(r => setTimeout(r, 40));
    expect(told).toEqual(['put failed', undefined]);
    expect(f.rows.size).toBe(1);
    expect(unsaved()).toBe(false);
  });
  it('a failed read of the inbox never overwrites what is waiting there', async () => {
    const f = fake({ ...empty, contacts: [c('1')] });
    f.fail.add('inbox');
    await expect(send('austin', { ...empty, contacts: [c('2')] }, [], f.q)).rejects.toThrow();
    expect(f.box()!.contacts.map(x => x.id)).toEqual(['1']);
  });
  it('someone else’s contacts sent at the same moment are kept', async () => {
    const f = fake({ ...empty, contacts: [c('1')] });
    f.hook.beforeSwap = () => f.write({ ...empty, contacts: [c('1'), c('9')] });
    await send('austin', { ...empty, contacts: [c('2')] }, [], f.q);
    expect(f.box()!.contacts.map(x => x.id)).toEqual(['1', '9', '2']);
  });
});

describe('taking it in', () => {
  it('stays queued until the agent’s data is saved, and is not applied twice after a restart in between', async () => {
    const f = fake(), first = state();
    await send('austin', empty, change(first, state([sale(1500)])), f.q);
    const w = await readWaiting('austin', f.q), saved = takeIn(first, w);
    expect(saved.sales[0].alp).toBe(1500);
    expect(saved.undo).toEqual([]);
    expect(f.rows.size).toBe(1);                                   // the save has not happened yet
    // the screen closed after saving, before taking it off; the agent then edits the sale
    const later = { ...saved, sales: [{ ...saved.sales[0], note: 'mine' }] };
    const again = takeIn(later, await readWaiting('austin', f.q));
    expect(again.sales).toEqual(later.sales);
    await settle('austin', w, again.settled, f.q);
    expect(f.rows.size).toBe(0);
  });
  it('taking out the only record is a change like any other', async () => {
    const f = fake(), first = state();
    await send('austin', empty, change(first, state([])), f.q);
    const w = await readWaiting('austin', f.q), saved = takeIn(first, w);
    expect(saved.sales).toEqual([]);
    expect(saved.settled).toHaveLength(1);
    await settle('austin', w, saved.settled, f.q);
    expect(nothing(await readWaiting('austin', f.q))).toBe(true);
  });
  it('taking off an earlier batch leaves what arrived since', async () => {
    const f = fake({ ...empty, contacts: [c('1')] }), first = state();
    await send('austin', empty, change(first, state([sale(1500)])), f.q);
    const w = await readWaiting('austin', f.q), saved = takeIn(first, w);
    await send('austin', { ...empty, contacts: [c('2')] }, change(state([sale(1500)]), state([sale(1800)])), f.q);
    f.hook.beforeSwap = () => f.write({ ...f.box()!, contacts: [...f.box()!.contacts, c('3')] });
    await settle('austin', w, saved.settled, f.q);
    expect(f.box()!.contacts.map(x => x.id)).toEqual(['2', '3']);
    expect(f.rows.size).toBe(1);
    expect(takeIn(saved, await readWaiting('austin', f.q)).sales[0].alp).toBe(1800);
  });
  it('an inbox already taken in is not laid over newer work when taking it off failed', async () => {
    const f = fake({ ...empty, patches: [{ id: 'a', set: { phone: 'new' } }] }), first = { ...state(), contacts: [c('a')] };
    const w = await readWaiting('austin', f.q), saved = takeIn(first, w);
    f.fail.add('swapInbox');
    await expect(settle('austin', w, saved.settled, f.q)).rejects.toThrow();
    const mine = { ...saved, contacts: [{ ...saved.contacts[0], phone: 'mine' }] };
    expect(takeIn(mine, await readWaiting('austin', f.q)).contacts[0].phone).toBe('mine');
  });
  describe('a long backlog', () => {
    const N = 401, book = (alp: number, n = N) => state(Array.from({ length: n }, (_, i) => ({ ...sale(alp), at: 1000 + i, contactId: `p${i}` })));
    const backlog = () => change(book(1200), book(1500)).map((ch, i) => ({ ...ch, at: i }));   // p0 is the oldest
    const ids = (w: { changes: ResultChange[] }) => w.changes.map(x => x.contactId);

    it('drains 401 changes over two reads, with a failed drop and a retry', async () => {
      const f = fake();
      await send('austin', empty, backlog().reverse(), f.q);
      const w1 = await readWaiting('austin', f.q);
      expect(ids(w1)).toEqual(Array.from({ length: 400 }, (_, i) => `p${i}`));
      const s1 = takeIn(book(1200), w1);
      expect(took(s1, w1)).toBe(true);                               // or it is never taken off
      f.fail.add('drop');
      await expect(settle('austin', w1, s1.settled, f.q)).rejects.toThrow('drop failed');
      expect(f.rows.size).toBe(N);
      f.fail.clear();
      // the agent works on; the same batch comes back and changes nothing
      const mine = { ...s1, sales: s1.sales.map(x => (x.contactId === 'p400' ? x : { ...x, note: 'mine' })) };
      const retry = await readWaiting('austin', f.q), s2 = takeIn(mine, retry);
      expect(ids(retry)).toEqual(ids(w1));
      expect(s2.sales).toEqual(mine.sales);
      expect(took(s2, retry)).toBe(true);
      await settle('austin', retry, s2.settled, f.q);
      expect([...f.rows.values()].map(x => x.contactId)).toEqual(['p400']);
      const w2 = await readWaiting('austin', f.q), s3 = takeIn(s2, w2);
      expect(took(s3, w2)).toBe(true);
      await settle('austin', w2, s3.settled, f.q);
      expect(f.rows.size).toBe(0);
      expect(s3.sales.every(x => x.alp === 1500)).toBe(true);
    });
    it('keeps every receipt still needed when an older change joins a retried batch', async () => {
      const f = fake(), all = backlog();
      const old = change(state([{ ...sale(1200), at: 5, contactId: 'late' }]), state([{ ...sale(1500), at: 5, contactId: 'late' }])).map(x => ({ ...x, at: -1 }));
      const start = book(1200); start.sales = [{ ...sale(1200), at: 5, contactId: 'late' }, ...start.sales];
      await send('austin', empty, all, f.q);
      const w1 = await readWaiting('austin', f.q), s1 = takeIn(start, w1);
      f.fail.add('drop');
      await expect(settle('austin', w1, s1.settled, f.q)).rejects.toThrow();
      f.fail.clear();
      await send('austin', empty, old, f.q);                         // sent late, stamped earlier: it pushes p399 out of the batch
      const w2 = await readWaiting('austin', f.q), s2 = takeIn(s1, w2);
      expect(ids(w2).slice(0, 2)).toEqual(['late', 'p0']);
      expect(ids(w2)).toHaveLength(400);
      expect(took(s2, w2)).toBe(true);
      expect(s2.settled!.map(x => x.id)).toContain(all[399].id);     // applied, still queued, and not in this batch
      await settle('austin', w2, s2.settled, f.q);
      const w3 = await readWaiting('austin', f.q), s3 = takeIn(s2, w3);
      expect(ids(w3)).toEqual(['p399', 'p400']);
      await settle('austin', w3, s3.settled, f.q);
      expect(f.rows.size).toBe(0);
      expect(s3.settled!.filter(x => x.why)).toEqual([]);            // nothing was applied twice and refused
      expect(s3.sales.every(x => x.alp === 1500)).toBe(true);
    });
    it('takes them off in small groups, so the request never gets too long', async () => {
      const f = fake(), sizes: number[] = [], drop = f.q.drop;
      f.q.drop = async (a, x) => { sizes.push(x.length); await drop(a, x); };
      await send('austin', empty, backlog(), f.q);
      const w = await readWaiting('austin', f.q);
      await settle('austin', w, takeIn(book(1200), w).settled, f.q);
      expect(sizes).toEqual([100, 100, 100, 100]);
    });
  });
  it('a refused change is kept for whoever made it, and never offered to the agent again', async () => {
    const f = fake(), mine = state([sale(999)]);
    await send('austin', empty, change(state(), state([sale(1500)])), f.q);
    const w = await readWaiting('austin', f.q), saved = takeIn(mine, w);
    expect(saved.sales).toEqual(mine.sales);
    await settle('austin', w, saved.settled, f.q);
    expect(nothing(await readWaiting('austin', f.q))).toBe(true);
    expect(await f.q.refused()).toEqual([expect.objectContaining({ agent: 'austin', why: 'changed' })]);
  });
});
