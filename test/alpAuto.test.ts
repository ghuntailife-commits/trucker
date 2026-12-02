import { describe, expect, it } from 'vitest';
import { alpOf } from '../app/ui/forms';

describe('ALP from the monthly premium', () => {
  it('is monthly x 12', () => {
    expect(alpOf('52.50')).toBe('630');
    expect(alpOf('$41.17')).toBe('494.04');
    expect(alpOf('')).toBe('');
  });
});
