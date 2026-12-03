import { describe, expect, it } from 'vitest';
import { uploadedAt } from '../src/library/library';

describe('library upload date', () => {
  it('reads the date from a sent-back contact id', () => {
    const t = Date.UTC(2026, 10, 27, 15, 36);
    expect(uploadedAt({ id: `lib-r${t.toString(36)}-0` })).toBe(t);
    expect(uploadedAt({ id: `c-${t.toString(36)}-lgo-600` })).toBe(t);
    expect(uploadedAt({ id: 'lib-3-0' })).toBeNull();
  });
});
