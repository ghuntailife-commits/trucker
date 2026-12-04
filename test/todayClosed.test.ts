// George (2026-12-03): sold, presented today and no-showed today never show on Today, even after a re-sort; and a
// dialed row keeps its filter tab (Fresh stays under Fresh once done). Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { buildToday } from '../src/rules/today';
import { DEFAULT_CONFIG } from '../src/rules/config';

describe('Today leaves out closed contacts', () => {
  const now = et(3, 19, 20, 12);
  it('drops sold, a sale on record, presented today, and a no-show from today', () => {
    const sold = contact({ tag: 'SOLD ;)' });
    const saleNoTag = contact({ dials: 1, lastDialed: et(2, 10, 0, 12) });
    const presToday = contact({ dials: 1, lastDialed: et(2, 10, 0, 12) });
    const nsToday = contact({ tag: 'NO SHOWED A SCHEDULED PRESENTATION', notes: '12/3: No-showed (appt 12/3 11:00 AM)', lastDialed: et(3, 11, 0, 12) });
    const nsOld = contact({ tag: 'NO SHOWED A SCHEDULED PRESENTATION', notes: '11/3: No-showed (appt 11/3 11:00 AM)', lastDialed: et(30, 11, 0, 11) });
    const fresh = contact();
    const rows = buildToday([sold, saleNoTag, presToday, nsToday, nsOld, fresh], { now, snap: now, savedOrder: [], closed: new Set([saleNoTag.id, presToday.id]) }, DEFAULT_CONFIG);
    const ids = rows.map(r => r.contact.id);
    expect(ids).toContain(fresh.id);
    expect(ids).toContain(nsOld.id);          // 11/3 is not 12/3
    for (const c of [sold, saleNoTag, presToday, nsToday]) expect(ids).not.toContain(c.id);
  });
  it('a dialed fresh contact keeps "Fresh" as what it was', () => {
    const f = contact();
    const snap = et(3, 9, 0, 12);
    const order = buildToday([f], { now: snap, snap, savedOrder: [] }, DEFAULT_CONFIG).map(r => r.contact.id);
    const after = buildToday([{ ...f, dials: 1, lastDialed: et(3, 9, 5, 12) }], { now: et(3, 9, 6, 12), snap, savedOrder: order }, DEFAULT_CONFIG);
    expect(after[0].done).toBe(true);
    expect(after[0].was).toBe('Fresh');
  });
});
