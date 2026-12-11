import { describe, expect, it } from 'vitest';
import { contact } from './helpers';
import { bestTime, buildList, goodNow, lastReached, pickupByLocalHour, recipeName } from '../src/contacts/dialList';
import type { LogEvent } from '../src/rules/types';

const now = Date.UTC(2026, 11, 10, 22); // 5 PM Eastern, 4 PM Central
const cs = [
  contact({ id: 'a', state: 'TX', zone: 'CT', tag: 'ASKED FOR A CALLBACK', dials: 4, phone: '(214) 555-0101' }),
  contact({ id: 'b', state: 'TX', zone: 'CT', tag: 'ASKED FOR A CALLBACK', dials: 1, phone: '(214) 555-0102' }),
  contact({ id: 'c', state: 'FL', zone: 'ET', tag: 'NO SHOWED', dials: 2, phone: '(305) 555-0103' }),
  contact({ id: 'd', state: 'TN', zone: 'CT', tag: '', dials: 0, phone: '(615) 555-0104' }),
  contact({ id: 'e', state: 'TN', zone: 'CT', tag: '', dials: 0, phone: '' }),
  contact({ id: 'f', state: 'TN', zone: 'CT', tag: '', dials: 0, phone: '(615) 555-0106' }),
];
const ctx = { now, lost: new Set<string>() };

describe('custom dialing list', () => {
  it('mixes groups in order: TX callbacks 3+, FL no-shows, 1 fresh TN', () => {
    const r = { name: '', groups: [{ pick: 'callback' as const, states: ['TX'], minDials: 3 }, { pick: 'noshow' as const, states: ['FL'] }, { pick: 'fresh' as const, states: ['TN'], take: 1 }] };
    const b = buildList(r, cs, ctx);
    expect(b.ids).toEqual(['a', 'c', 'd']);
    expect(b.per).toEqual([{ match: 1, took: 1 }, { match: 1, took: 1 }, { match: 2, took: 1 }]);   // no number = never in a list
    expect(recipeName(r)).toBe('TX callbacks 3+ · FL no-shows · TN fresh');
  });
  it('never takes a contact twice', () => {
    const b = buildList({ name: '', groups: [{ pick: 'any', states: ['TX'] }, { pick: 'callback', states: [] }] }, cs, ctx);
    expect(b.ids).toEqual(['a', 'b']);
  });
});

describe('best time to call', () => {
  const ev = (id: string, at: number, kind: 'Dial' | 'Tag', reach = false): LogEvent => ({ at, contactId: id, list: 'L', first: '', last: '', phone: '', kind, count: 1, tag: '', dials: 0, reach });
  it('uses the hour they picked up before, in their time', () => {
    const log = [ev('a', Date.UTC(2026, 11, 3, 23, 20), 'Tag', true)];   // 5:20 PM Central
    const b = bestTime(cs[0], lastReached(log).get('a'), []);
    expect(b?.label).toBe('around 5 PM their time');
    expect(goodNow(cs[0], b, now)).toBe(true);   // 4 PM Central is within an hour
  });
  it('else the agent best pick-up hour with 20+ dials', () => {
    const log: LogEvent[] = [];
    for (let i = 0; i < 20; i++) log.push(ev('d', Date.UTC(2026, 11, 1, 15, i), 'Dial'));   // 9 AM Central
    for (let i = 0; i < 5; i++) log.push(ev('d', Date.UTC(2026, 11, 1, 15, i), 'Tag', true));
    const rates = pickupByLocalHour(log, () => 'CT');
    expect(bestTime(cs[3], undefined, rates)?.label).toBe('9 AM–10 AM their time');
  });
});
