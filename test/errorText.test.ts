import { describe, it, expect } from 'vitest';
import { callErrorText } from '../src/twilio/errorText';

describe('callErrorText', () => {
  it('turns Twilio codes into plain words', () => {
    expect(callErrorText({ code: 31208, message: 'PermissionDeniedError' })).toMatch(/allow the microphone/);
    expect(callErrorText({ message: 'UnknownError (31000): General Error' })).toMatch(/Reconnecting/);
    expect(callErrorText({ code: 99999, message: 'Something odd' })).toBe('Something odd');
  });
});
