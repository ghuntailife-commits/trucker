import { describe, expect, it } from 'vitest';
import { byTeam, listCost, split, sumDays, teamNames, useFrom, type Row } from '../src/costs/byAgent';
import { dayBounds, daysBetween } from '../src/costs/useStore';

const dial = (a: string, carrier?: string): Row => ({ agent_id: a, type: 'call.dialed', payload: { source: 'twilio', ...(carrier ? { carrier } : {}) } });
const done = (a: string, secs: number, carrier?: string): Row => ({ agent_id: a, type: 'call.completed', payload: { source: 'twilio', ...(carrier ? { carrier } : {}), data: { object: { duration: secs } } } });
const text = (a: string): Row => ({ agent_id: a, type: 'message.sent', payload: { source: 'twilio' } });

describe('dialer costs by agent and team', () => {
  it('counts each agent\'s Dispatch dials, talk minutes (rounded up) and texts; Quo rows are left out', () => {
    const u = useFrom([dial('a'), dial('a'), done('a', 61), done('a', 0), text('a'), dial('b', 'telnyx'), done('b', 30, 'telnyx'),
      { agent_id: 'a', type: 'call.completed', payload: { source: 'quo', data: { object: { duration: 600 } } } }, { agent_id: null, type: 'call.dialed', payload: { source: 'twilio' } }]);
    expect(u.a).toMatchObject({ dials: 2, calls: 1, mins: 2, texts: 1 });
    expect(u.b).toMatchObject({ dials: 1, calls: 1, mins: 1, texts: 0 });
    expect(u.b.carrier.twilio).toBe(0);
    expect(listCost(u.a)).toBeGreaterThan(listCost(u.b));
  });
  it('splits the real bill by share, adds days, and groups teams by the top lead', () => {
    const d1 = useFrom([dial('george'), done('george', 120), dial('gracie'), done('gracie', 120)]);
    const d2 = useFrom([dial('braga'), done('braga', 240)]);
    const total = sumDays([d1, d2]);
    const names = teamNames([{ id: 'george', name: 'George Hunt' }, { id: 'gracie', name: 'Gracie L', leadId: 'george' }, { id: 'braga', name: 'Braga S' }, { id: 'seth', name: 'Seth P' }]);
    expect(names.gracie.team).toBe("George's team");
    expect(names.braga.team).toBe('No team');
    const rows = split(total, 100, names);
    expect(rows.reduce((s, r) => s + r.cost, 0)).toBeCloseTo(100, 1);
    expect(rows[0].id).toBe('braga');
    const teams = byTeam(rows);
    expect(teams.find(t => t.team === "George's team")?.agents).toBe(2);
    expect(split(total, null, names).every(r => r.cost === r.list)).toBe(true);
  });
  it('Eastern day bounds and day lists', () => {
    const [a, b] = dayBounds('2026-12-11');
    expect(new Date(a).toISOString()).toBe('2026-12-11T05:00:00.000Z');
    expect(b - a).toBe(86_400_000);
    expect(daysBetween('2026-11-29', '2026-12-02')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  });
});
