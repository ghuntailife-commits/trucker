// Display names and photos (George, 2026-11-28).
import { describe, expect, it } from 'vitest';
import { cleanProfile, shownName } from '../src/team/profile';

describe('profile', () => {
  it('keeps a tidy name and a small photo', () => {
    expect(cleanProfile({ display: '  Big   G ', photo: 'data:image/jpeg;base64,AAAA' })).toEqual({ display: 'Big G', photo: 'data:image/jpeg;base64,AAAA' });
    expect(cleanProfile({})).toEqual({});
  });
  it('turns down long names and odd files', () => {
    expect('error' in cleanProfile({ display: 'x'.repeat(41) })).toBe(true);
    expect('error' in cleanProfile({ photo: 'data:text/html;base64,AA' })).toBe(true);
    expect('error' in cleanProfile({ photo: 'data:image/png;base64,' + 'A'.repeat(130_000) })).toBe(true);
  });
  it('shows the display name when set', () => {
    expect(shownName('George', { display: 'G' })).toBe('G');
    expect(shownName('George', { display: ' ' })).toBe('George');
    expect(shownName('George', null)).toBe('George');
  });
});
