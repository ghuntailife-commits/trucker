import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { byNeed, leadMix } from '../src/admin/leadMix';

describe('agents lead mix', () => {
  const now = et(3, 20, 0, 12);
  const day = 86_400_000;
  it('sorts a list into fresh, working, worn, resting, no number and closed', () => {
    const cs = [
      contact(), contact(), contact({ dials: 1, lastDialed: now - day }), contact({ dials: 15, lastDialed: now - 2 * day }),
      contact({ phone: '', backup: '' }), contact({ dials: 3, holdUntil: now + 5 * day }), contact({ tag: 'SOLD ;)' }),
      contact({ tag: 'HUNG UP/ NOT INTERESTED' }), contact({ tag: 'BAD NUMBER' }), contact({ tag: 'ASKED FOR A CALLBACK' }),
    ];
    const m = leadMix(cs, now);
    expect([m.total, m.fresh, m.working, m.worn, m.noNumber, m.resting, m.won, m.notInterested, m.dead, m.callbacks]).toEqual([10, 2, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(m.byDials[0]).toBe(2); expect(m.byDials[14]).toBe(1);
    expect(m.newPerDay).toBe(0.1);
    expect(m.daysLeft).toBe(20);
  });
  it('flags who needs contacts, numbers or a nudge', () => {
    const busy = leadMix([...Array.from({ length: 40 }, () => contact({ dials: 1, lastDialed: now - day })), contact()], now);
    expect(busy.flags).toContain('needs');
    const noNums = leadMix(Array.from({ length: 30 }, () => contact({ phone: '', backup: '' })), now);
    expect(noNums.flags).toContain('numbers');
    const idle = leadMix(Array.from({ length: 60 }, () => contact()), now);
    expect(idle.flags).toEqual(['idle']);
    expect(byNeed([{ mix: idle, n: 'a' }, { mix: busy, n: 'b' }]).map(r => r.n)).toEqual(['b', 'a']);
  });
});
