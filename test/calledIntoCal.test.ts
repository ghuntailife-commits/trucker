// Called into shows on the calendar at the time of the call, with its result. Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { calendarItems } from '../src/calendar/events';
import { TAGS } from '../src/rules/tags';

describe('called into on the calendar', () => {
  const c = contact({ first: 'Rowan', tag: TAGS.sold, notes: '11/20: Scheduled Fri 11/20 3:00 PM | 11/20: No-showed (appt 11/20 3:00 PM)' });
  const tag = { at: et(23, 12, 40), contactId: c.id, kind: 'Tag', tag: TAGS.calledInto } as never;
  const sale = { at: et(23, 12, 56), contactId: c.id, calledInto: true, alpType: 'Standard', alp: 627 } as never;
  it('shows as an appointment at the call time, marked sold, without a second Sold block', () => {
    const items = calendarItems([c], [sale], [], [tag], et(16, 0), et(30, 0), et(23, 18), TZ);
    expect(items.map(x => [x.kind, x.label, x.at])).toEqual([['appt', 'Called into', et(23, 12, 40)]]);
    expect(items[0].detail).toBe('Sold · Standard ALP $627');
  });
  it('asks how it went when no result is in yet', () => {
    const items = calendarItems([c], [], [], [tag], et(16, 0), et(30, 0), et(23, 18), TZ);
    expect(items[0].detail).toMatch(/How did it go/);
  });
});
