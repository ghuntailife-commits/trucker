import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { amendResult, type AmendState } from '../src/rules/amend';
import { withNoProd, type SaleRecord } from '../src/rules/results';
import { TAGS } from '../src/rules/tags';

const base: SaleRecord = { at: et(14, 12), contactId: 'c1', alpType: 'Standard', alp: 1500, monthly: 90, wholeLife: 0, adb: 0, email: '', note: '', calledInto: false };

describe('No prod', () => {
  it('takes the ALP out but keeps the sale and the real ALP', () => {
    const n = withNoProd(base, true, et(16, 9));
    expect(n.alp).toBe(0);
    expect(n.noProd).toEqual({ at: et(16, 9), alp: 1500 });
    expect(n.monthly).toBe(90);
    expect(withNoProd(n, true, et(17, 9))).toBe(n);   // marking twice changes nothing
  });

  it('counts it again', () => {
    const back = withNoProd(withNoProd(base, true, et(16, 9)), false, et(16, 10));
    expect(back.alp).toBe(1500);
    expect(back.noProd).toBeUndefined();
  });

  it('stays No prod when the sale is edited', () => {
    const c = contact({ tag: TAGS.sold });
    const sale = withNoProd({ ...base, contactId: c.id }, true, et(16, 9));
    const st: AmendState = { contacts: [c], log: [], noSales: [], sales: [sale] };
    const r = amendResult(st, { from: 'sold', index: 0 }, 'sold',
      { sale: { alpType: 'Standard', alp: 1800, monthly: 100, wholeLife: 0, adb: 0, email: '', note: '' } }, et(16, 11), TZ);
    if ('error' in r) throw new Error(r.error);
    expect(r.state.sales[0].alp).toBe(0);
    expect(r.state.sales[0].noProd).toEqual({ at: et(16, 9), alp: 1800 });
  });
});
