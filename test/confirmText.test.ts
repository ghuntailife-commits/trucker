import { describe, expect, it } from 'vitest';
import { isConfirmText, confirmsAppt } from '../src/rules/confirmText';
import { TAGS } from '../src/rules/tags';

describe('a text that confirms the appointment', () => {
  it('reads yes-like replies as confirmed', () => {
    for (const t of ['Yes', 'yes!', 'YES', 'Yep', 'Confirmed', 'ok', 'Sounds good', 'See you then', "I'll be there", '👍', 'Yes sir', 'Liked “Hi Pat, this is the agent. You\'re all set for Wednesday”'])
      expect(isConfirmText(t), t).toBe(true);
  });
  it('leaves changes and questions for the agent', () => {
    for (const t of ['No', 'Yes but can we do 5 instead', "Can't make it", 'Can we reschedule', 'ok what time?', 'Cancel', 'Who is this?', 'Laughed at “Hi”', 'Busy today'])
      expect(isConfirmText(t), t).toBe(false);
  });
  it('only for a booked appointment still ahead and not yet confirmed', () => {
    const now = Date.UTC(2026, 11, 2, 16);
    const c = { tag: TAGS.scheduled, callAt: now + 86_400_000, confirmedAt: null };
    expect(confirmsAppt(c, 'Yes', now)).toBe(true);
    expect(confirmsAppt({ ...c, confirmedAt: now - 3_600_000 }, 'Yes', now)).toBe(false);
    expect(confirmsAppt({ ...c, tag: '' }, 'Yes', now)).toBe(false);
    expect(confirmsAppt({ ...c, callAt: now - 5 * 3_600_000 }, 'Yes', now)).toBe(false);
  });
});
