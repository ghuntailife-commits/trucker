// George (2026-12-07): the meeting introduction email. Made-up names only.
import { describe, expect, it } from 'vitest';
import { buildFollowUp, emailProblems, type IntroEmail } from '../src/email/followUp';
import { blankSignature } from '../src/email/followUp';
import { meetingWhen } from '../app/ui/introEmail';
import { et } from './helpers';

const sig = { ...blankSignature('Pat Example', 'pat@example.com'), phone: '555-010-0000' };
const base: IntroEmail = { kind: 'intro', first: 'Sam', to: 'sam@example.com', cc: 'advisor@example.com', others: true, group: 'Local 123',
  when: 'on Thursday at 6pm', advisor: true, foc: true, termWhole: true, letter: false, signoff: 'Have a wonderful day,' };

describe('meeting introduction email', () => {
  it('greets both, names the agent and the union, and has the key points', () => {
    const b = buildFollowUp(base, sig, et(7, 9, 0, 12));
    expect(b.subject).toBe('About Sam’s Union Benefits Meeting');
    expect(b.html).toContain('Good Morning Sam and to whomever it may concern,');
    expect(b.html).toContain('My name is Pat Example, and I am an agent with Globe Life.');
    expect(b.html).toContain('provided through Local 123');
    expect(b.html).toContain('in our meeting on Thursday at 6pm.');
    expect(b.html).toContain('financial advisor');
    expect(b.html).toContain('Freedom of Choice Certificate');
    expect(b.html).toContain('Term vs. Whole Life');
    expect(b.cc).toBe('advisor@example.com');
    expect(b.attachments).toEqual([]);
    expect(b.text).toContain('Sam’s permanent');
    expect(emailProblems(base, { hasUpload: false })).toEqual([]);
  });
  it('leaves out what is unticked, and needs the letter when it is attached', () => {
    const e = { ...base, others: false, advisor: false, foc: false, termWhole: false, group: '', when: '', letter: true };
    const b = buildFollowUp(e, sig, et(7, 18, 0, 12));
    expect(b.html).toContain('Good Evening Sam,');
    expect(b.html).not.toContain('whomever');
    expect(b.html).not.toContain('financial advisor');
    expect(b.html).not.toContain('Freedom of Choice');
    expect(b.html).toContain('provided through their union');
    expect(b.html).toContain('in our meeting.');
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
