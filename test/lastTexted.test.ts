// Texted mark on the Contacts list. Made-up notes only.
import { describe, expect, it } from 'vitest';
import { lastTexted } from '../src/rules/notes';

describe('lastTexted', () => {
  it('finds the latest text day', () => {
    expect(lastTexted('12/1: No answer | 12/3: Texted (Quo): "Hi there" | 12/8: Texted (Dispatch): "Following up" | 12/9: No answer')).toBe('12/8');
    expect(lastTexted('12/7 3:05 PM: Texted (Quo): "Card"')).toBe('12/7');
  });
  it('null when never texted', () => {
    expect(lastTexted('12/1: No answer | Text from them: "yes"')).toBeNull();
    expect(lastTexted('')).toBeNull();
  });
});
