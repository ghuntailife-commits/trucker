import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { TAGS } from '../src/rules/tags';
import { dueReminders } from '../app/ui/reminders';

describe('reminder cards (George, 2026-12-16)', () => {
  const at = et(20, 16), c = contact({ tag: TAGS.scheduled, callAt: at });
  it('shows a card 10 minutes before and another when the appointment starts', () => {
    expect(dueReminders([c], at - 8 * 60_000).map(r => r.early)).toEqual([10]);
    const start = dueReminders([c], at + 60_000);
    expect(start.map(r => r.early)).toEqual([0]);
    expect(start[0].key).not.toBe(dueReminders([c], at - 8 * 60_000)[0].key);
  });
});
