import { describe, expect, it } from 'vitest';
import { micProblem, telnyxErrorText } from '../src/live/useTelnyx';

// the shape Telnyx reports: { error, sessionId }
const ev = (code: number, message: string) => ({ error: { code, message }, sessionId: 's1' });
const blocked = ev(42001, 'Microphone access denied');

describe('micProblem', () => {
  it('says a blocked microphone is blocked, with the steps for this kind of computer', () => {
    expect(micProblem(blocked, false)?.short).toBe('Your microphone is blocked');
    expect(micProblem(blocked, false)?.text).toMatch(/Allow.*reload.*Windows Settings.*desktop apps/);
    expect(micProblem(blocked, true)?.text).toMatch(/System Settings/);
    expect(micProblem(blocked, true)?.text).not.toMatch(/Windows/);
  });
  it('tells a missing or busy microphone apart from a blocked one', () => {
    expect(micProblem(ev(42002, 'No microphone found'))?.text).toMatch(/Plug in your headset/);
    expect(micProblem(ev(42003, 'Failed to access microphone'))?.text).toMatch(/other apps/);
  });
  it('reads a bare error too', () => { expect(micProblem({ code: 42001 })).not.toBeNull(); });
  it('leaves every other error alone', () => {
    for (const e of [ev(42004, 'x'), ev(45002, 'WebSocket error'), ev(44003, 'Failed to hang up cleanly'), null, undefined, 'x', {}, { error: null }]) expect(micProblem(e)).toBeNull();
  });
  it('is what the calling banner shows', () => {
    expect(telnyxErrorText(blocked)).toMatch(/^Your microphone is blocked/);
    expect(telnyxErrorText(ev(45002, 'WebSocket error'))).toMatch(/internet connection dropped/);
  });
});
