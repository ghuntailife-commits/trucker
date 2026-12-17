// The Phone tab (George, 2026-11-28): conversations and missed calls from logged events. Made-up numbers only.
import { describe, expect, it } from 'vitest';
import { afterHours, conversations, missedCalls, missedRow, type PhoneEvent } from '../src/phone/inbox';
import { inboundTwiml } from '../src/twilio/twilio';
import { cellMachine } from '../src/twilio/cell';
import { et } from './helpers';

const who = (p: string) => (p === '6155550101' ? { id: 'c1', name: 'Sam Sample' } : null);
const E = (id: string, type: string, phone: string, at: number, payload: unknown = {}): PhoneEvent => ({ id, type, phone, at, payload });

describe('phone tab', () => {
  const ev: PhoneEvent[] = [
    E('a', 'message.sent', '+16155550101', et(28, 10), { source: 'twilio', text: 'Hi Sam' }),
    E('b', 'message.received', '+16155550101', et(28, 11), { source: 'twilio', data: { object: { text: 'Call me at 3' } } }),
    E('c', 'message.received', '+16155550199', et(28, 9), { data: { object: { text: 'Who is this' } } }),
    E('d', 'message.delivered', '+16155550199', et(28, 12), { data: { object: { text: 'George with benefits' } } }),
    E('e', 'message.sent', '+16155550177', et(27, 9), { source: 'twilio' }),
    E('f', 'message.failed', '+16155550177', et(27, 9, 1), { source: 'twilio' }),
  ];
  it('groups texts by person, newest conversation first, with unread counts', () => {
    const cs = conversations(ev, who, { '6155550199': et(28, 9, 30) });
    expect(cs.map(c => c.phone)).toEqual(['6155550199', '6155550101', '6155550177']);
    expect(cs[1].who?.name).toBe('Sam Sample');
    expect(cs[1].msgs.map(m => m.mine)).toEqual([true, false]);
    expect(cs[1].unread).toBe(1);
    expect(cs[0].unread).toBe(0);
    expect(cs[0].last.via).toBe('Quo');
    expect(cs[2].msgs[0]).toMatchObject({ text: '(text sent)', failed: true });
  });
  it('lists missed calls with voicemail and after hours', () => {
    const calls: PhoneEvent[] = [
      E('m1', 'call.missed', '+16155550101', et(28, 22)),
      E('v1', 'call.voicemail', '+16155550101', et(28, 22, 1), { data: { object: { recordingUrl: 'https://x.test/vm' } } }),
      E('q1', 'call.completed', '+16155550199', et(28, 14), { data: { object: { direction: 'incoming', status: 'missed' } } }),
      E('q2', 'call.completed', '+16155550199', et(28, 15), { data: { object: { direction: 'incoming', status: 'completed', answeredAt: 'x', duration: 40 } } }),
      E('t1', 'call.completed', '+16155550111', et(28, 15), { source: 'twilio', data: { object: { direction: 'outgoing', status: 'no-answer' } } }),
    ];
    const m = missedCalls(calls, who);
    expect(m.map(x => x.id)).toEqual(['m1', 'q1']);
    expect(m[0]).toMatchObject({ afterHours: true, voicemail: 'https://x.test/vm', who: { name: 'Sam Sample' } });
    expect(m[1]).toMatchObject({ afterHours: false, via: 'Quo', voicemail: '' });
  });
  it('knows after hours', () => {
    expect(afterHours(et(28, 8, 59))).toBe(true);
    expect(afterHours(et(28, 9))).toBe(false);
    expect(afterHours(et(28, 21))).toBe(true);
    expect(afterHours(et(29, 12))).toBe(true);   // Sunday
  });
  it('incoming Dispatch calls report how the ringing ended', () => {
    const t = inboundTwiml({ agent: 'sam', base: 'https://d.test', from: '+16155550101' });
    expect(t).toContain('action="https://d.test/api/twilio/inbound-done?a=sam&amp;p=%2B16155550101"');
    expect(t).not.toContain('<Record');
    expect(inboundTwiml({ agent: null, base: 'https://d.test', from: '+1' })).toContain('<Record');
    expect(missedRow('CA1', 'sam', '+16155550101', 'no-answer')).toMatchObject({ id: 'call.missed:CA1', type: 'call.missed', applied: true });
  });
  it("a forwarded call the cell's voicemail takes still counts as missed (George, 2026-12-16)", () => {
    const t = inboundTwiml({ agent: 'sam', base: 'https://d.test', from: '+16155550101', cell: '+16155550199', name: 'Pat' });
    expect(t).toContain('machineDetection="Enable"');
    expect(cellMachine('machine_end_beep')).toBe(true);
    expect(cellMachine('fax')).toBe(true);
    expect(cellMachine('human')).toBe(false);
    expect(cellMachine(undefined)).toBe(false);
  });
});
