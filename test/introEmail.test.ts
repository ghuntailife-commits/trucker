// George (2026-12-07): the meeting introduction email. Made-up names only.
import { describe, expect, it } from 'vitest';
import { buildFollowUp, emailProblems, blankSignature, type IntroEmail } from '../src/email/followUp';
import { meetingWhen } from '../app/ui/introEmail';
import { et } from './helpers';

const sig = { ...blankSignature('Pat Example', 'pat@example.com'), phone: '555-010-0000' };
const base: IntroEmail = { kind: 'intro', first: 'Sam', to: 'sam@example.com', cc: '', audience: 'union', group: 'Local 123',
  when: 'on Thursday at 6pm', guests: true, letter: false, signoff: 'Have a wonderful day,' };

describe('meeting introduction email', () => {
  it('is written to the contact: activate the no-cost benefits, go over the permanent benefit', () => {
    const b = buildFollowUp(base, sig, et(7, 9, 0, 12));
    expect(b.html).toContain('Good Morning Sam,');
    expect(b.html).toContain('My name is Pat Example, and I am an agent with Globe Life.');
    expect(b.html).toContain('as a member of Local 123');
    expect(b.html).toContain('In our meeting on Thursday at 6pm, we will <b>activate your no-cost benefits</b>');
    for (const t of ['AIL Plus Discount Card', 'Will Kit', 'Accidental Death', 'Freedom of Choice', 'Whole life, not term', 'welcome to join']) expect(b.html).toContain(t);
    expect(b.attachments).toEqual([]);   // the benefits are an overview, nothing attached
    expect(emailProblems(base, { hasUpload: false })).toEqual([]);
  });
  it('a trucker gets the transportation wording and no letter', () => {
    const b = buildFollowUp({ ...base, audience: 'trucker', group: '', guests: false, when: '' }, sig, et(7, 18, 0, 12));
    expect(b.html).toContain('Good Evening Sam,');
    expect(b.html).toContain('as a member of the transportation industry');
    expect(b.html).not.toContain('union,');
    expect(b.text).not.toContain('letter');
    expect(b.html).not.toContain('welcome to join');
    expect(b.html).toContain('In our meeting, we will');
  });
  it('the letter is attached only when ticked, and then needs the PDF', () => {
    const e = { ...base, letter: true };
    const b = buildFollowUp(e, sig, et(7, 9, 0, 12));
    expect(b.html).toContain('attached the letter');
    expect(b.attachments.map(a => a.filename)).toEqual(['Meeting Letter.pdf']);
    expect(emailProblems(e, { hasUpload: false })).toEqual(['the meeting letter PDF']);
  });
  it('words the booked time', () => {
    const now = et(7, 9, 0, 12);   // Monday
    expect(meetingWhen(et(7, 18, 0, 12), now)).toBe('today at 6pm');
    expect(meetingWhen(et(8, 17, 30, 12), now)).toBe('tomorrow at 5:30pm');
    expect(meetingWhen(et(10, 18, 0, 12), now)).toBe('on Thursday at 6pm');
    expect(meetingWhen(et(6, 18, 0, 12), now)).toBe('');
  });
});
