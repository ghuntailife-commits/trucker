import { describe, expect, it } from 'vitest';
import { carrierRefused } from '../src/live/useTelnyx';

describe('carrierRefused', () => {
  it('reads a blocked or rejected call as the phone company refusing the number', () => {
    expect(carrierRefused({ cause: 'NETWORK_BLOCKED' })).toBe(true);
    expect(carrierRefused({ cause: 'CALL_REJECTED' })).toBe(true);
    expect(carrierRefused({ cause: 'UNALLOCATED_NUMBER' })).toBe(true);
    expect(carrierRefused({ sipCode: 603 })).toBe(true);
  });
  it('treats a plain or missing cause as a connection problem', () => {
    expect(carrierRefused({})).toBe(false);
    expect(carrierRefused({ cause: 'NORMAL_CLEARING', sipCode: 200 })).toBe(false);
    expect(carrierRefused({ cause: 'PURGE' })).toBe(false);
  });
});
