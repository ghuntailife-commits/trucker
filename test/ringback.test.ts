import { describe, expect, it } from 'vitest';
import { ringOn } from '../src/live/ringback';
describe('ringback', () => {
  it('rings 2 seconds, then 4 quiet', () => {
    expect([0, 1.9, 2, 5.9, 6, 7.5].map(ringOn)).toEqual([true, true, false, false, true, true]);
  });
});
