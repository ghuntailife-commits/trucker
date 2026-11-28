import { describe, it, expect } from 'vitest';
import { dialProblem } from '../src/twilio/dialCheck';

describe('dialProblem', () => {
  it('lets real US numbers through', () => {
    expect(dialProblem('+16155550123')).toBeNull();
    expect(dialProblem('(615) 555-2368')).toBeNull();
  });
  it('stops numbers Twilio would refuse', () => {
    expect(dialProblem('615-555')).toMatch(/10-digit/);
    expect(dialProblem('+11235550123')).toMatch(/isn't a real/);
    expect(dialProblem('+14165550123')).toMatch(/isn't a US number/);
    expect(dialProblem('+18765550123')).toMatch(/Caribbean/);
  });
});
