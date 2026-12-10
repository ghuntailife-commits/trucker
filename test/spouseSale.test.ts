// Husband and wife on the same application: one sale, two policies. Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { spouseRecord, spouseNote, type SaleRecord } from '../src/rules/results';
import { amendResult } from '../src/rules/amend';
import { funnel, salesSummary } from '../src/reports/results';
import { calendarItems } from '../src/calendar/events';
import { TAGS } from '../src/rules/tags';

const c = contact({ first: 'Avery', last: 'Stone', tag: TAGS.sold });
const base = { monthly: 50, wholeLife: 10000, adb: 0, email: '', note: '' };
const main: SaleRecord = { ...base, at: et(10, 15), contactId: c.id, calledInto: false, alpType: 'Trial', alp: 600,
  who: { first: 'Avery', last: 'Stone', phone: '', company: '', list: 'Texas' } };
const wife = spouseRecord(main, { first: 'Jordan', last: '', sale: { ...base, alpType: 'Standard', alp: 900, monthly: 75 } });
const tag = { at: et(10, 15), contactId: c.id, kind: 'Tag', tag: TAGS.sold, count: 1 } as never;
const pres = { at: et(10, 14), contactId: c.id, kind: 'Tag', tag: TAGS.scheduled, count: 1 } as never;

describe('spouse on a sale', () => {
  it('saves the spouse with her own type and ALP, the contact last name and the same moment', () => {
    expect(wife).toMatchObject({ spouse: true, alpType: 'Standard', alp: 900, at: main.at, contactId: c.id, who: { first: 'Jordan', last: 'Stone' } });
    expect(spouseNote({ first: 'Jordan', last: 'Stone', sale: wife }, et(10, 15), TZ)).toMatch(/: Spouse Jordan Stone also sold - Standard ALP \$900\.00/);
  });
  it('adds both ALPs, splits Trial and Standard, and counts one sale', () => {
    const s = salesSummary([main, wife], [pres, tag], et(10, 18), TZ, 10000);
    expect(s.alp).toBe(1500);
    expect(s.trial.alp).toBe(600); expect(s.standard.alp).toBe(900);
    expect(s.count).toBe(1);
    const f = funnel([pres, tag], [main, wife], { from: et(1, 0), to: et(30, 0) } as never);
    expect(f.sold).toBe(1);
  });
  it('shows one Sold block on the calendar with the spouse in its detail', () => {
    const items = calendarItems([c], [main, wife], [], [], et(9, 0), et(12, 0), et(10, 18), TZ).filter(x => x.kind === 'sold');
    expect(items).toHaveLength(1);
    expect(items[0].detail).toBe('Trial ALP $600 + spouse Standard ALP $900'.replace('Standard ALP', 'Standard'));
  });
  it('a sale changed to no sale takes the spouse policy with it; editing a sale can add the spouse', () => {
    const st = { contacts: [c], log: [tag], sales: [main, wife], noSales: [] };
    const r = amendResult(st, { from: 'sold', index: 0 }, 'presented', { noSale: { objections: ['Price'], reason: '', followUp: '', followUpNote: '' } }, et(11, 9), TZ);
    expect('state' in r && r.state.sales).toEqual([]);
    const r2 = amendResult({ ...st, sales: [main] }, { from: 'sold', index: 0 }, 'sold', { sale: { ...base, alpType: 'Trial', alp: 600 }, spouse: { first: 'Jordan', last: 'Stone', sale: { ...base, alpType: 'Standard', alp: 900 } } }, et(11, 9), TZ);
    expect('state' in r2 && r2.state.sales.map(s => [s.alpType, s.alp, !!s.spouse])).toEqual([['Trial', 600, false], ['Standard', 900, true]]);
    expect('state' in r2 && r2.state.log.filter(e => e.tag === TAGS.sold)).toHaveLength(1);
  });
  it('editing the spouse policy keeps the one Sold row in the log', () => {
    const st = { contacts: [c], log: [tag], sales: [main, wife], noSales: [] };
    const r = amendResult(st, { from: 'sold', index: 1 }, 'sold', { sale: { ...base, alpType: 'Standard', alp: 1000 } }, et(11, 9), TZ);
    expect('state' in r && r.state.log).toHaveLength(1);
    expect('state' in r && r.state.sales.find(s => s.spouse)?.alp).toBe(1000);
  });
});
