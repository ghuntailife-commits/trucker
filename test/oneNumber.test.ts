// Which of our numbers a contact has seen (George, 2026-12-29). Made-up numbers.
import { describe, expect, it } from 'vitest';
import { linesOf, owned } from '../src/phone/oneNumber';
import { pickFrom } from '../src/quo/localMatch';
import { telnyxCanText } from '../src/telnyx/sms';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200'];
const dialed = (from: string) => ({ type: 'call.dialed', payload: { from } });
const got = (to: unknown) => ({ type: 'message.received', payload: { data: { object: { from: '+18045550999', to } } } });

it('reads calls and texts both ways, latest first', () => {
  expect(linesOf([got(TW[0]), { type: 'message.sent', payload: { from: TW[1] } }, dialed(TX[0]), dialed(TW[0])])).toEqual(['3295550100', '8045550101', '8045550200']);
  expect(linesOf([{ type: 'call.dialed', payload: null }, got([TW[0]])])).toEqual(['3295550100']);
});
it('finds the carrier a number is on now, also after it moved', () => {
  expect(owned({ twilio: TW, telnyx: TX }, TX[0], 'twilio')).toEqual({ carrier: 'telnyx', from: TX[0] });
  expect(owned({ twilio: [...TW, TX[0]], telnyx: [] }, TX[0], 'telnyx')).toEqual({ carrier: 'twilio', from: TX[0] });
  expect(owned({ twilio: TW, telnyx: TX }, '+19995550000', 'twilio')).toBeNull();
});
it('the daily cap steers a first call only', () => {
  const o = { used: { '3295550100': 100 }, cap: 100 };
  expect(pickFrom(TW, '+13295550999', null, o).from).toBe(TW[1]); expect(pickFrom(TW, '+13295550999', TW[0], o).from).toBe(TW[0]);
});

// PhoneNumberCampaign as documented in Telnyx's own SDK (messaging-10dlc/phone-number-campaigns)
const doc = (phoneNumber: string, more: object) => ({ campaignId: '4b300178-131c-d902-d54e-72d90ba1620j', createdAt: '2026-11-30T19:00:00Z', updatedAt: '2026-12-01T19:00:00Z', phoneNumber, ...more });
describe('telnyxCanText', () => {
  it('yes only for ASSIGNED', async () => {
    expect(await telnyxCanText('+18045550301', async () => doc('+18045550301', { assignmentStatus: 'ASSIGNED', tmobileNumberMappingStatus: 'ADDED' }))).toBe(true);
    for (const [i, s] of ['FAILED_ASSIGNMENT', 'PENDING_ASSIGNMENT', 'PENDING_UNASSIGNMENT', 'FAILED_UNASSIGNMENT'].entries())
      expect(await telnyxCanText(`+1804555031${i}`, async () => doc(`+1804555031${i}`, { assignmentStatus: s }))).toBe(false);
  });
  it('not on any campaign (404) is no; anything unclear is unknown, and asked again', async () => {
    expect(await telnyxCanText('+18045550320', async () => { throw Object.assign(new Error('Not found'), { status: 404 }); })).toBe(false);
    const n = '+18045550321';
    for (const bad of [async () => { throw Object.assign(new Error('x'), { status: 500 }); }, async () => doc(n, {}), async () => doc('+18045550999', { assignmentStatus: 'ASSIGNED' }), async () => ({}), async () => null])
      expect(await telnyxCanText(n, bad)).toBeNull();
    expect(await telnyxCanText(n, async () => doc(n, { assignmentStatus: 'ASSIGNED' }))).toBe(true);
  });
});
