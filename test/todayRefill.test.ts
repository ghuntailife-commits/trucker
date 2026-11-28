// Gracie stuck at 197 (George, 2026-11-28): contacts that fill in after the last re-sort must stay on Today once dialed.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { buildToday, joinOrder } from '../src/rules/today';
import { DEFAULT_CONFIG } from '../src/rules/config';

describe('Today refill', () => {
  const cfg = { ...DEFAULT_CONFIG, listSize: 10 };
  const all = Array.from({ length: 30 }, (_, i) => contact({ id: `c${i}`, seq: i, phone: `555555${String(1000 + i).slice(-4)}` }));
  const sorted = buildToday(all, { now: et(28, 9), snap: et(28, 9), savedOrder: [] }, cfg);
  const order = sorted.map(r => r.contact.id);

  it('keeps a dialed fill-in on the list as done', () => {
    // all 10 dialed, then 2 of them booked (they leave), so 2 fresh contacts fill in
    let cs = all.map(c => order.includes(c.id) ? { ...c, dials: 1, lastDialed: et(28, 10) } : c);
    cs = cs.map(c => c.id === order[0] || c.id === order[1] ? { ...c, tag: 'SCHEDULED' } : c);
    const ctx = { now: et(28, 11), snap: et(28, 9), savedOrder: order };
    const before = buildToday(cs, ctx, cfg);
    const fill = before.find(r => !r.done)!.contact;
    expect(before.filter(r => r.done)).toHaveLength(8);
    // she dials the fill-in: it joins the saved order and stays, done
    const ids = new Set(before.map(r => r.contact.id));
    const order2 = joinOrder(order, fill.id, fill.lastDialed, et(28, 11, 5), ids);
    const cs2 = cs.map(c => c.id === fill.id ? { ...c, dials: 1, lastDialed: et(28, 11, 5) } : c);
    const after = buildToday(cs2, { ...ctx, now: et(28, 11, 6), savedOrder: order2 }, cfg);
    expect(after.find(r => r.contact.id === fill.id)?.done).toBe(true);
    expect(after.filter(r => r.done)).toHaveLength(9);
  });
  it('leaves the order alone for contacts not on Today or not newly dialed', () => {
    expect(joinOrder(order, 'x', null, et(28, 11), new Set())).toBe(order);
    expect(joinOrder(order, 'c29', 5, 5, new Set(['c29']))).toBe(order);
    expect(joinOrder(order, order[0], null, et(28, 11), new Set(order))).toBe(order);
  });
});
