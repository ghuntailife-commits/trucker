import { describe, expect, it } from 'vitest';
import { addApptNote, apptNotes, changeNote, editableText } from '../src/calendar/apptNotes';
import { apptTimesInNotes } from '../src/calendar/events';
import { eventNote } from '../src/brief/text';
import type { Contact } from '../src/rules/types';

const TZ = 'America/New_York', NOW = Date.UTC(2026, 11, 29, 22, 0);
const c = (notes = '') => ({ id: 'x', first: 'Ann', last: 'Lee', phone: '', backup: '', tag: 'SCHEDULED', callAt: NOW + 3_600_000, notes } as unknown as Contact);

describe('appointment notes', () => {
  it('adds a dated line word for word and leaves the booking alone', () => {
    const r = addApptNote(c('12/1: Scheduled Fri 1/2 3:00 PM'), 'Call him @ 5pm |\n wife joins', NOW, TZ).contact;
    expect(r.notes).toBe('12/1: Scheduled Fri 1/2 3:00 PM | 12/29: Appointment note: Call him @ 5pm / wife joins');
    expect([r.tag, r.callAt]).toEqual(['SCHEDULED', NOW + 3_600_000]);
    expect(addApptNote(c('a'), '  ', NOW, TZ).ignored).toBe(true);
  });
  it('edits one note, keeping its date and the other lines', () => {
    const start = c('12/1: hi | 12/2: Appointment note: old | 12/3: Hung up');
    expect(changeNote(start, '12/2: Appointment note: old', 'new').contact.notes).toBe('12/1: hi | 12/2: Appointment note: new | 12/3: Hung up');
    expect(changeNote(start, '12/1: hi', 'hello').contact.notes).toMatch(/^12\/1: hello \| /);
    expect(changeNote(start, '12/2: Appointment note: old', null).contact.notes).toBe('12/1: hi | 12/3: Hung up');
  });
  it('refuses a stale note, an empty one, and lines Dispatch wrote', () => {
    const start = c('12/2: Appointment note: old | 12/3: No-showed (appt 12/3 3:00 PM)');
    expect(changeNote(start, '12/2: Appointment note: older', 'x').refused).toMatch(/somewhere else/);
    expect(changeNote(start, '12/2: Appointment note: old', ' ').refused).toBeTruthy();
    expect(changeNote(start, '12/3: No-showed (appt 12/3 3:00 PM)', 'x').refused).toBeTruthy();
    for (const l of ['12/1: Call notes (AI): x', '12/1: Texted (Quo): "x"', '12/1: Text from them: "x"', '12/1: Quo call: 1m 2s', 'Bad number: 555', '12/1: Scheduled Fri 1/2 3:00 PM']) expect(editableText(l)).toBeNull();
    expect(editableText('12/1: wife home after 5')).toBe('wife home after 5');
    expect(editableText('Union member since 2015')).toBe('Union member since 2015');
  });
  it('lists newest first, and a time typed in a note is never an appointment time', () => {
    expect(apptNotes('12/1: Appointment note: a | x | 12/2: Appointment note: b').map(n => n.text)).toEqual(['b', 'a']);
    expect(apptTimesInNotes('12/1: Appointment note: missed appt 11/13 11:00 AM', NOW, TZ)).toEqual([]);
    expect(apptTimesInNotes('12/1: Scheduled Fri 11/13 11:00 AM', NOW, TZ).length).toBe(3);
  });
  it('leads the prep on the Google event, and stays off an invite', () => {
    const x = c('12/1: hi | 12/2: Appointment note: bring kit');
    expect(eventNote(x, NOW, false)).toMatch(/YOUR NOTES:\n• 12\/2: bring kit\n\nRECENT NOTES:\n• 12\/1: hi$/);
    expect(eventNote(x, NOW, true)).not.toContain('bring kit');
  });
});
