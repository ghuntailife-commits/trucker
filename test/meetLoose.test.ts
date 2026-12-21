// Meet files on no calendar event (George, 2026-11-30). Made-up contacts.
import { describe, expect, it } from 'vitest';
import { docStart, pairLooseDocs, type CalEvent } from '../src/meet/present';

const appt = (id: string, iso: string, summary = 'Avery Calloway - Acme - (214) 555-0101 - TX'): CalEvent => ({ id, summary, start: { dateTime: iso } });

describe('Meet files on no event', () => {
  it('reads the meeting start from the file name', () => {
    expect(new Date(docStart({ id: 'a', name: 'Meeting started 2026/11/30 14:57 EST - Notes by Gemini' })).toISOString()).toBe('2026-11-30T19:57:00.000Z');
    expect(new Date(docStart({ id: 'b', name: 'abc-defg-hij (2026-11-30 14:57 GMT-5) - Transcript' })).toISOString()).toBe('2026-11-30T19:57:00.000Z');
    expect(new Date(docStart({ id: 'c', name: 'Notes by Gemini', createdTime: '2026-11-30T20:40:00Z' })).toISOString()).toBe('2026-11-30T20:10:00.000Z');
  });
  it('puts an instant meeting on the appointment that starts closest', () => {
    const out = pairLooseDocs([
      { id: 'n1', name: 'Meeting started 2026/11/30 14:57 EST - Notes by Gemini' },
      { id: 't1', name: 'Meeting started 2026/11/30 14:57 EST - Transcript' },
    ], [appt('e1', '2026-11-30T14:00:00-05:00'), appt('e2', '2026-11-30T15:00:00-05:00')], new Set());
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('e2');
    expect(out[0].attachments?.map(a => a.fileId)).toEqual(['n1', 't1']);
  });
  it("prefers the contact's appointment over a reminder at the same time", () => {
    const out = pairLooseDocs([{ id: 'n1', name: 'Meeting started 2026/11/30 14:57 EST - Notes by Gemini' }],
      [appt('r', '2026-11-30T15:00:00-05:00', 'Reset • walk, water, refocus'), appt('e2', '2026-11-30T15:00:00-05:00')], new Set(), e => e.id === 'e2');
    expect(out[0].id).toBe('e2');
  });
  it('skips files already on an event, and lists ones no appointment fits', () => {
    const out = pairLooseDocs([
      { id: 'old', name: 'Meeting started 2026/11/30 14:57 EST - Notes by Gemini' },
      { id: 'x', name: 'Meeting started 2026/11/29 09:00 EST - Notes by Gemini' },
    ], [appt('e2', '2026-11-30T15:00:00-05:00')], new Set(['old']));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('doc-x');
    expect(out[0].summary).toBe('Meeting started 2026/11/29 09:00 EST');
  });
});

describe('not a presentation', () => {
  it('is flagged and not kept', async () => {
    const { readPresTool, notAPresentation } = await import('../src/meet/present');
    expect(readPresTool({ is_presentation: false, summary: 'Only George was on.' })?.notPresentation).toBe(true);
    expect(notAPresentation('This was not a presentation to a contact. George Hunt was the only attendee.', { presOutcome: 'Unclear' } as never)).toBe(true);
    expect(notAPresentation('Avery listened and wants to think.', { presOutcome: 'Unclear' } as never)).toBe(false);
    expect(notAPresentation('Not a presentation', { presOutcome: 'Sold' } as never)).toBe(false);
  });
});

describe('Today and This week ranges', () => {
  it('Today is midnight to midnight Eastern; This week starts Monday', async () => {
    const { rangeFor } = await import('../src/reports/results');
    const now = Date.parse('2026-11-30T22:00:00Z');   // Monday 5 PM ET
    const t = rangeFor('today', now, 'America/New_York');
    expect([new Date(t.from).toISOString(), new Date(t.to).toISOString()]).toEqual(['2026-11-30T05:00:00.000Z', '2026-12-01T05:00:00.000Z']);
    expect(new Date(rangeFor('week', Date.parse('2026-12-03T15:00:00Z'), 'America/New_York').from).toISOString()).toBe('2026-11-30T05:00:00.000Z');
  });
});

describe('No answer after Dispatch already logged it', () => {
  it('is quiet, and Voicemail still adds the note without another dial', async () => {
    const { dialerAction } = await import('../src/rules/engine');
    const c = { id: 'x', first: 'Avery', last: 'Calloway', phone: '2145550101', backup: '', notes: '', tag: '', dials: 3, lastDialed: Date.now() - 5000 } as never;
    const a = dialerAction(c, 'noanswer', Date.now(), undefined, {});
    expect(a.ignored).toBe(true); expect(a.message).toBe('');
    const v = dialerAction(c, 'voicemail', Date.now(), undefined, {});
    expect(v.ignored).toBeFalsy(); expect(v.contact.dials).toBe(3); expect(v.contact.notes).toMatch(/Left voicemail/);
  });
});

// George, 2026-12-21: Tony's presentation (his appointment moved to Saturday afterwards) landed on Erik's 4 PM no-show.
describe('a Meet file named after another appointment', () => {
  it("goes on the named contact, not on whoever had the slot", async () => {
    const { docPerson, docTitleBase, pairLooseDocs, matchEvent } = await import('../src/meet/present');
    const people = [{ id: 'erik', n: 'Erik Morrow', p: '(757) 555-0181' }, { id: 'tony', n: 'Tony Mathis', p: '(832) 555-0121' }];
    const name = 'Tony Mathis - UPS - (832) 555-0121 - TX - 2026/12/20 16:09 EST - Notes by Gemini';
    expect(docTitleBase(name)).toBe('Tony Mathis - UPS - (832) 555-0121 - TX');
    expect(docTitleBase('abc-defg-hij (2026-11-30 14:57 GMT-5) - Transcript')).toBe('abc-defg-hij');
    expect(docPerson(name, people)?.id).toBe('tony');
    expect(docPerson('Meeting started 2026/11/30 14:57 EST - Notes by Gemini', people)).toBeNull();
    const erik4pm: CalEvent = { id: 'e1', summary: 'Erik Morrow - Waste Co - (757) 555-0181 - VA', start: { dateTime: '2026-12-20T16:00:00-05:00' } };
    const who = (e: CalEvent) => matchEvent(e, people)?.id ?? null;
    const out = pairLooseDocs([{ id: 'n1', name }], [erik4pm], new Set(), e => !!who(e), who);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('doc-n1');
    expect(who(out[0])).toBe('tony');
    // an instant meeting names nobody: still paired by time
    expect(pairLooseDocs([{ id: 'n2', name: 'Meeting started 2026/12/20 16:09 EST - Notes by Gemini' }], [erik4pm], new Set(), e => !!who(e), who)[0].id).toBe('e1');
  });
});

describe('taking a note line back off', () => {
  it('removes only the exact dated line', async () => {
    const { dropNoteLine } = await import('../src/rules/engine');
    const n = '12/19: Dispatch call: 0m 39s | 12/20: Presentation notes (AI): Tony joined.  Why it didn\'t close: x. | 12/20: Called back';
    expect(dropNoteLine(n, "Presentation notes (AI): Tony joined. Why it didn't close: x.")).toBe('12/19: Dispatch call: 0m 39s | 12/20: Called back');
    expect(dropNoteLine(n, 'Presentation notes (AI): someone else')).toBe(n);
  });
});
