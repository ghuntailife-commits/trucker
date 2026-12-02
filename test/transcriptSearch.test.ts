// Searching full transcripts (George, 2026-12-02). Made-up transcript.
import { describe, expect, it } from 'vitest';
import { findInText } from '../src/coach/search';

const T = 'Agent: Do you take any medications?\nContact: Just metformin for my sugar, and lisinopril.\nAgent: Who is your doctor?\nContact: Dr. Patel over at Riverside Clinic.\nAgent: Great.';

describe('transcript search', () => {
  it('finds a medication and shows where it was said', () => {
    const s = findInText(T, 'Metformin')!;
    expect(s).toHaveLength(1);
    expect(s[0]).toContain('metformin for my sugar');
  });
  it('needs every word, in any order', () => {
    expect(findInText(T, 'patel riverside')).not.toBeNull();
    expect(findInText(T, 'patel insulin')).toBeNull();
  });
  it('ignores one-letter words and empty searches', () => {
    expect(findInText(T, '  ')).toBeNull();
    expect(findInText(T, 'a')).toBeNull();
  });
  it('gives at most 3 snippets', () => {
    expect(findInText(Array(10).fill('the doctor said ' + 'x '.repeat(100)).join(' '), 'doctor')!.length).toBe(3);
  });
});
