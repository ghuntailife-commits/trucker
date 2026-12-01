// Reminders for appointments and callbacks (made-up contacts only).
import { describe, expect, it } from 'vitest';
import { dueReminders } from '../app/ui/reminders';
import { TAGS } from '../src/rules/tags';
import { contact, et } from './helpers';

describe('dueReminders', () => {
  it('reminds 10 minutes before an appointment, and a callback at its time', () => {
    const ap = contact({ first: 'Appt', tag: TAGS.scheduled, callAt: et(10, 16), status: 'Good' });
    const cb = contact({ first: 'Cb', tag: TAGS.callback, callAt: et(10, 15), status: 'Good', dials: 1, lastDialed: et(10, 9) });
    expect(dueReminders([ap, cb], et(10, 14, 30)).map(r => r.name.split(' ')[0])).toEqual([]);
    expect(dueReminders([ap, cb], et(10, 15, 1)).map(r => r.kind)).toEqual(['callback']);
    expect(dueReminders([ap, cb], et(10, 15, 51)).map(r => r.kind)).toEqual(['callback', 'appt']);
  });
  it('stops once the callback was dialed after its time', () => {
    const cb = contact({ first: 'Cb', tag: TAGS.callback, callAt: et(10, 15), status: 'Good', dials: 2, lastDialed: et(10, 15, 5) });
    expect(dueReminders([cb], et(10, 15, 10))).toEqual([]);
  });
});
