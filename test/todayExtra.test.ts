// George (2026-12-07): "always bring back callable leads any time someone re-sorts". Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { buildToday } from '../src/rules/today';
import { DEFAULT_CONFIG } from '../src/rules/config';

describe('Re-sort brings back everyone callable', () => {
  const morning = et(7, 9, 0, 12);   // the morning re-sort
  const dialed = (h: number) => contact({ dials: 3, lastDialed: et(7, h, 0, 12) });
  it('no-answers from this morning come back after a re-sort at 10:45, after anyone due', () => {
    const a = dialed(10), b = contact({ dials: 3, lastDialed: et(7, 10, 30, 12) });   // under an hour ago, so the catch-up rule has not brought them back yet
    const fresh = contact();
    const ni = contact({ tag: 'HUNG UP/ NOT INTERESTED BUT THEY WERE REACHED, AND ARE THE CORRECT PERSON', dials: 2, lastDialed: et(7, 9, 30, 12) });
    const dnc = contact({ tag: 'EXPLICITLY ASKED TO BE ADDED TO DO NOT CALL LIST OR HAD AN ADVERSE ENOUGH REACTION TO REMOVE', dials: 1, lastDialed: et(7, 9, 30, 12) });
    const noPhone = contact({ phone: '', backup: '' });
    const now = et(7, 10, 45, 12);
    // before the re-sort they show as done this pass
    const before = buildToday([a, b, fresh, ni, dnc, noPhone], { now, snap: morning, savedOrder: [a.id, b.id] }, DEFAULT_CONFIG);
    expect(before.filter(r => !r.done).map(r => r.contact.id)).toEqual([fresh.id]);
    // after: the snap moves to now and they're back, below the fresh contact
    const after = buildToday([a, b, fresh, ni, dnc, noPhone], { now, snap: now, savedOrder: [] }, DEFAULT_CONFIG);
    const ids = after.map(r => r.contact.id);
    expect(ids[0]).toBe(fresh.id);
    expect(ids).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(after.find(r => r.contact.id === a.id)!.why).toBe('Extra pass');
    for (const c of [ni, dnc, noPhone]) expect(ids).not.toContain(c.id);
    expect(after.every(r => !r.done)).toBe(true);
  });
  it('an extra dialed after the re-sort stays on as done', () => {
    const a = dialed(10);
    const snap = et(7, 10, 45, 12);
    const order = buildToday([a], { now: snap, snap, savedOrder: [] }, DEFAULT_CONFIG).map(r => r.contact.id);
    const rows = buildToday([{ ...a, dials: 4, lastDialed: et(7, 10, 50, 12) }], { now: et(7, 10, 51, 12), snap, savedOrder: order }, DEFAULT_CONFIG);
    expect(rows).toHaveLength(1);
    expect(rows[0].done).toBe(true);
  });
  it('a timed callback still waits for its time', () => {
    const cb = contact({ tag: "ASKED FOR A CALLBACK BECAUSE THEY'RE BUSY OR THEY'RE INTERESTED", callAt: et(7, 15, 0, 12), dials: 1, lastDialed: et(7, 9, 0, 12) });
    const now = et(7, 10, 45, 12);
    expect(buildToday([cb], { now, snap: now, savedOrder: [] }, DEFAULT_CONFIG)).toHaveLength(0);
  });
});
