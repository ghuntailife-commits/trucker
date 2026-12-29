// One Dispatch number per contact (George, 2026-12-29). Made-up numbers.
import { describe, expect, it } from 'vitest';
import { knownIn, linesOf, textRoute } from '../src/phone/oneNumber';
import { pickFrom } from '../src/quo/localMatch';
import { telnyxCanText } from '../src/telnyx/sms';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200', '+19195550201'];
const pools = { twilio: TW, telnyx: TX };
const dialed = (from: string) => ({ type: 'call.dialed', payload: { source: 'twilio', from } });
const sent = (from: string) => ({ type: 'message.sent', payload: { source: 'twilio', from } });
const got = (to: string) => ({ type: 'message.received', payload: { source: 'twilio', data: { object: { from: '+18045550999', to } } } });
const yes = async () => true, no = async () => false;

describe('the numbers a contact knows', () => {
  it('reads calls, texts we sent and texts they sent, latest first', () => {
    expect(linesOf([got(TW[0]), sent(TW[1]), dialed(TX[0]), dialed(TW[0])])).toEqual(['3295550100', '8045550101', '8045550200']);
    expect(linesOf([{ type: 'call.dialed', payload: null }, { type: 'message.received', payload: { data: { object: { to: [TW[0]] } } } }])).toEqual(['3295550100']);
  });
  it('a carrier finds its own number behind a newer one from the other carrier', () => {
    expect(knownIn(TX, linesOf([sent(TW[0]), dialed(TX[1]), dialed(TX[0])]))).toBe(TX[1]);
    expect(knownIn(TX, ['3295550100'])).toBeNull();
  });
});

describe('textRoute', () => {
  it('Ivan: called from a Telnyx number, texts set to Twilio → texts from the number he called from', async () => {
    expect(await textRoute(linesOf([dialed(TX[0])]), pools, 'twilio', yes)).toEqual({ carrier: 'telnyx', from: TX[0] });
  });
  it('a reply goes from the number they texted', async () => {
    expect(await textRoute(linesOf([got(TW[1]), dialed(TX[0])]), pools, 'twilio', yes)).toEqual({ carrier: 'twilio', from: TW[1] });
  });
  it('when that number can\'t text yet, stays on the last one that texted them', async () => {
    expect(await textRoute(linesOf([dialed(TX[0]), sent(TW[0])]), pools, 'twilio', no)).toEqual({ carrier: 'twilio', from: TW[0] });
    expect(await textRoute(linesOf([dialed(TX[0])]), pools, 'twilio', no)).toBeNull();
  });
});

describe('calls', () => {
  it('a known number is kept even when it is resting for the day', () => {
    expect(pickFrom(TW, '+18045550999', TW[0], { used: { '3295550100': 100 }, cap: 100 }).from).toBe(TW[0]);
    expect(pickFrom(TW, '+13295550999', null, { used: { '3295550100': 100 }, cap: 100 }).from).toBe(TW[1]);
  });
});

describe('telnyxCanText', () => {
  it('only a number on an approved campaign, and unclear means no', async () => {
    expect(await telnyxCanText('+18045550301', async () => ({ assignmentStatus: 'ASSIGNED' }))).toBe(true);
    expect(await telnyxCanText('+18045550302', async () => ({ assignmentStatus: 'PENDING_ASSIGNMENT' }))).toBe(false);
    expect(await telnyxCanText('+18045550303', async () => { throw new Error('404'); })).toBe(false);
  });
});
