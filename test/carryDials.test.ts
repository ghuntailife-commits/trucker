// George (2026-12-07): a moved contact shows 0 dials to the new agent; Dispatch keeps the running total. Made-up contacts.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { carryMoved, startFresh, totalDials } from '../src/library/carry';
import { planTransfer } from '../src/library/transfer';
import { buildToday } from '../src/rules/today';
import { DEFAULT_CONFIG } from '../src/rules/config';

describe('dials carried between agents', () => {
  it('a transfer starts the new agent at 0 dials, fresh, with the total kept', () => {
    const c = contact({ dials: 6, lastDialed: et(1, 10, 0, 12), state: 'TX', callbackTries: 1 });
    const [line] = planTransfer([c], { name: 'Agent A' }, { name: 'Agent B', states: ['Texas'] }, [], { now: et(7, 14, 0, 12), tz: 'America/New_York', nextId: () => 'n1' });
    const m = line.contact!;
    expect(m.dials).toBe(0); expect(m.lastDialed).toBeNull(); expect(m.priorDials).toBe(6); expect(totalDials(m)).toBe(6);
    expect(m.notes).toContain('Moved from Agent A to Agent B');
    const now = et(7, 14, 5, 12);
    expect(buildToday([m], { now, snap: now, savedOrder: [] }, DEFAULT_CONFIG)[0].why).toBe('Fresh');
    // moved again later: the total keeps adding up
    expect(totalDials(startFresh({ ...m, dials: 3, lastDialed: now }))).toBe(9);
  });
  it('a tagged contact keeps its timing', () => {
    const cb = contact({ tag: "ASKED FOR A CALLBACK BECAUSE THEY'RE BUSY OR THEY'RE INTERESTED", dials: 2, lastDialed: et(6, 10, 0, 12) });
    const m = startFresh(cb);
    expect(m.dials).toBe(0); expect(m.priorDials).toBe(2); expect(m.lastDialed).toBe(cb.lastDialed);
  });
  it('contacts moved before this rule are fixed when the new agent opens Dispatch, once', () => {
    const moved = contact({ dials: 5, lastDialed: et(1, 10, 0, 12), addedAt: et(7, 13, 0, 12), notes: '12/1: No answer | 12/7: Moved from Agent A to Agent B' });
    const fixed = carryMoved(moved);
    expect(fixed.dials).toBe(0); expect(fixed.priorDials).toBe(5);
    expect(carryMoved(fixed)).toBe(fixed);
    // dialed by the new agent after the move: left alone
    const worked = { ...moved, lastDialed: et(7, 15, 0, 12) };
    expect(carryMoved(worked)).toBe(worked);
    // never moved: left alone
    const own = contact({ dials: 5, lastDialed: et(1, 10, 0, 12), addedAt: et(7, 13, 0, 12), notes: '12/1: No answer' });
    expect(carryMoved(own)).toBe(own);
  });
});
