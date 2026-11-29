import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { amdRow, badNumberCause, completedRow, e164, endStatus, missedRow, packState, readState, recKey, recordingRow, sipFor, telnyxEnv, telnyxMissing } from '../src/telnyx/telnyx';
import { validTelnyx } from '../src/telnyx/server';

describe('telnyx basics', () => {
  it('needs both keys', () => {
    expect(telnyxEnv({ TELNYX_API_KEY: 'k' })).toBeNull();
    expect(telnyxEnv({ TELNYX_API_KEY: ' k ', TELNYX_PUBLIC_KEY: 'p' })).toEqual({ apiKey: 'k', publicKey: 'p' });
    expect(telnyxMissing({ TELNYX_API_KEY: 'k' })).toEqual(['TELNYX_PUBLIC_KEY']);
  });
  it('reads numbers from SIP addresses and plain digits', () => {
    expect(e164('sip:+16155550123@sip.telnyx.com')).toBe('+16155550123');
    expect(e164('6155550123')).toBe('+16155550123');
    expect(e164('gencredabc@sip.telnyx.com')).toBe('');
    expect(sipFor('gencred1')).toBe('sip:gencred1@sip.telnyx.com');
  });
  it('packs call state both ways and ignores junk', () => {
    const s = { k: 'ob' as const, a: 'george', p: '+16155550123', r: 'george-abc123', o: 'v3:xyz' };
    expect(readState(packState(s))).toEqual(s);
    expect(readState('not base64 json')).toBeNull();
    expect(readState('')).toBeNull();
  });
});

describe('telnyx rows', () => {
  it('stores a finished call with its talk time', () => {
    const r = completedRow({ leg: 'L1', session: 'S1', agent: 'george', phone: '+16155550123', cause: 'normal_clearing', answeredAt: '2026-11-28T15:00:00Z', endedAt: '2026-11-28T15:02:03Z' });
    expect(r.id).toBe('call.completed:L1');
    expect((r.payload as any).source).toBe('twilio');
    expect((r.payload as any).data.object).toMatchObject({ duration: 123, status: 'answered', direction: 'outgoing' });
  });
  it('names unanswered endings like Twilio and marks bad numbers', () => {
    expect(endStatus('user_busy', false)).toBe('busy');
    expect(endStatus('timeout', false)).toBe('no-answer');
    expect(endStatus('normal_clearing', true)).toBe('answered');
    expect(badNumberCause('404')).toBe(true);
    expect(badNumberCause('486')).toBe(false);
    const r = completedRow({ leg: 'L2', session: '', agent: 'a', phone: 'p', cause: 'not_found', endedAt: '2026-11-28T15:00:00Z', bad: true });
    expect((r.payload as any).data.object).toMatchObject({ status: 'failed', badNumber: true, duration: 0 });
  });
  it('gives recordings a link with a key', () => {
    const r = recordingRow({ leg: 'L3', session: 'S', agent: 'a', phone: 'p', base: 'https://www.dispatchdialer.com', secret: 's', started: '2026-11-28T15:00:00Z', ended: '2026-11-28T15:00:45Z', voicemail: true });
    expect(r.type).toBe('call.voicemail');
    expect((r.payload as any).data.object.recordingUrl).toBe(`https://www.dispatchdialer.com/api/telnyx/rec/L3?k=${recKey('s', 'L3')}`);
    expect((r.payload as any).data.object.duration).toBe(45);
  });
  it('stores the voicemail check the way the screen reads it', () => {
    expect((amdRow({ ref: 'r1', agent: 'a', phone: 'p', leg: 'L', result: 'machine' })!.payload as any).answeredBy).toBe('machine_start');
    expect((amdRow({ ref: 'r1', agent: 'a', phone: 'p', leg: 'L', result: 'human' })!.payload as any).answeredBy).toBe('human');
    expect(amdRow({ ref: 'r1', agent: 'a', phone: 'p', leg: 'L', result: 'not_sure' })).toBeNull();
    expect(missedRow('L', null, '+16155550123', 'no-agent').type).toBe('call.missed');
  });
});

describe('telnyx webhook check', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const body = '{"data":{"event_type":"call.hangup"}}';
  const now = 1_764_400_000_000, ts = String(now / 1000);
  const sig = sign(null, Buffer.from(`${ts}|${body}`), privateKey).toString('base64');
  it('accepts a real signature', async () => { expect(await validTelnyx(body, sig, ts, raw, now)).toBe(true); });
  it('refuses a changed body, an old timestamp, or no signature', async () => {
    expect(await validTelnyx(body + ' ', sig, ts, raw, now)).toBe(false);
    expect(await validTelnyx(body, sig, ts, raw, now + 10 * 60_000)).toBe(false);
    expect(await validTelnyx(body, null, ts, raw, now)).toBe(false);
  });
});
