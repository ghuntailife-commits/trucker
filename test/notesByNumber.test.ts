import { describe, expect, it } from 'vitest';
import { splitByNumber } from '../src/rules/notes';

describe('splitByNumber', () => {
  it('puts notes from before a promoted backup under the old number', () => {
    const notes = ['Worked at UPS 10 yrs', '12/1: Hung up, said wrong number', 'Bad number: 615-555-0100', '12/4: Backup 615-555-0199 is now the main number', '12/5: Left voicemail'].join(' | ');
    const s = splitByNumber(notes, '615-555-0199');
    expect(s.now).toEqual(['12/5: Left voicemail', '12/4: Backup 615-555-0199 is now the main number', 'Worked at UPS 10 yrs']);
    expect(s.old).toEqual(['Bad number: 615-555-0100', '12/1: Hung up, said wrong number']);
  });
  it('a bad-number line alone splits too', () => {
    const s = splitByNumber('11/30: No answer | Bad number: 615-555-0100 | 12/2: No answer', '615-555-0199');
    expect(s.old).toEqual(['Bad number: 615-555-0100', '11/30: No answer']);
    expect(s.now).toEqual(['12/2: No answer']);
    expect(s.oldNumber).toBe('615-555-0100');
  });
  it('no switch: everything is now', () => {
    const s = splitByNumber('11/30: No answer | 12/2: Voicemail', '615-555-0199');
    expect(s.old).toEqual([]); expect(s.now).toEqual(['12/2: Voicemail', '11/30: No answer']);
  });
});
