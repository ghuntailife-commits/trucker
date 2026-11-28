// Each agent's voicemail greeting (George, 2026-11-28).
import { describe, expect, it } from 'vitest';
import { greetingKey, greetingTwiml, STANDARD_GREETING } from '../src/twilio/greeting';
import { voicemailTwiml } from '../src/twilio/twilio';

describe('voicemail greeting', () => {
  const o = { base: 'https://d.test', secret: 's', agent: 'sam' };
  it('plays a recording from a link that cannot be guessed', () => {
    const t = greetingTwiml({ kind: 'recorded', wav: 'UklGRg==', v: 7 }, o);
    expect(t).toBe(`<Play>https://d.test/api/twilio/greeting/sam?v=7&amp;k=${greetingKey('s', 'sam', 7)}</Play>`);
    expect(greetingKey('s', 'sam', 7)).not.toBe(greetingKey('s', 'sam', 8));
  });
  it('reads a typed greeting, safely', () => {
    expect(greetingTwiml({ kind: 'typed', text: 'Hi <you> & me' }, o)).toBe('<Say voice="Polly.Joanna-Neural">Hi &lt;you&gt; &amp; me</Say>');
  });
  it('falls back to the standard greeting', () => {
    for (const g of [null, { kind: 'standard' as const }, { kind: 'recorded' as const }, { kind: 'typed' as const, text: ' ' }]) expect(greetingTwiml(g, o)).toContain(STANDARD_GREETING);
  });
  it('the greeting goes before the beep', () => {
    const t = voicemailTwiml({ agent: 'sam', base: 'https://d.test', from: '+16155550101', greeting: '<Play>x</Play>' });
    expect(t.indexOf('<Play>x</Play>')).toBeLessThan(t.indexOf('<Record'));
  });
});
