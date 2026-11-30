// Telnyx texting (George, 2026-11-30). Made-up numbers.
import { describe, expect, it } from 'vitest';
import { telnyxFailedRow, telnyxInboundRow, telnyxSmsProblem } from '../src/telnyx/sms';
import { quoNote } from '../src/quo/events';

describe('Telnyx texts', () => {
  it('a reply is stored like a Quo text', () => {
    const row = telnyxInboundRow({ id: 'm1', text: 'Sounds good', from: { phone_number: '+16155550199' }, to: [{ phone_number: '+16155550100' }] }, 'george');
    expect(row?.id).toBe('message.received:m1');
    expect(row?.phone).toBe('+16155550199');
    expect(quoNote(row as Parameters<typeof quoNote>[0])).toBe('Text from them: "Sounds good"');
  });
  it('counts pictures', () => {
    const row = telnyxInboundRow({ id: 'm2', text: '', from: { phone_number: '+16155550199' }, to: [{ phone_number: '+16155550100' }], media: [{}, {}] }, null);
    expect(((row!.payload as { data: { object: { text: string } } }).data.object.text)).toBe('[2 pictures]');
  });
  it('only failed texts become a failure row', () => {
    expect(telnyxFailedRow({ id: 'm3', to: [{ phone_number: '+16155550199', status: 'delivered' }] }, 'george')).toBeNull();
    const bad = telnyxFailedRow({ id: 'm4', to: [{ phone_number: '+16155550199', status: 'delivery_failed' }], errors: [{ code: '40300' }] }, 'george');
    expect(bad?.id).toBe('message.failed:m4');
    expect(quoNote(bad as Parameters<typeof quoNote>[0])).toContain('texted STOP');
  });
  it('explains errors in plain words', () => {
    expect(telnyxSmsProblem('40010')).toContain('10DLC');
    expect(telnyxSmsProblem('99999', 'Odd thing')).toBe('Telnyx said: Odd thing');
  });
});
