// George 2026-12-04: "make the number rest after 8 dials, then worn out after 14". Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { dial } from '../src/rules/engine';
import { DEFAULT_CONFIG as CFG } from '../src/rules/config';
import { restWhy } from '../src/library/resting';
import { DAY_MS } from '../src/rules/time';

const dials = (c: ReturnType<typeof contact>, k: number, d = 1) => { let x = c; for (let i = 0; i < k; i++) x = dial(x, et(d + i, 10), CFG).contact; return x; };

describe('rest after 8 dials, worn out after 14', () => {
  it('a one-number contact rests 7 days at dial 8', () => {
    const x7 = dials(contact(), 7);
    expect(x7.callAt).toBeNull();
    const r = dial(x7, et(20, 10), CFG);
    expect(r.contact.dials).toBe(8);
    expect(r.contact.callAt).toBe(et(20, 10) + 7 * DAY_MS);
    expect(r.contact.notes).toMatch(/8 dials, no one reached, resting until/);
    expect(r.message).toMatch(/resting 7 days/);
  });
  it('with a backup it rests at 8 and the backup is dialed next round; no swap at 7', () => {
    const c = contact({ backup: '(214) 555-0999' }), main = c.phone;
    const x7 = dials(c, 7);
    expect(x7.phone).toBe(main);
    const r = dial(x7, et(20, 10), CFG);
    expect(r.contact.phone).toBe('(214) 555-0999');
    expect(r.contact.backup).toBe(main);
    expect(r.message).toMatch(/then the backup number/);
  });
  it('rests only once; at 14 it is worn out and goes to the library', () => {
    const x13 = dials(contact(), 13);
    expect(x13.dials).toBe(13);
    const x14 = dial(x13, et(28, 10), CFG).contact;
    expect(restWhy(x13, et(14, 10))).toBeNull();
    expect(restWhy(x14, et(29, 10))).toBe('worn');
  });
});
