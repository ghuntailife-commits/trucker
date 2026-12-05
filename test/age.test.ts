import { describe, expect, it } from 'vitest';
import { ageOf } from '../src/contacts/age';

const now = Date.UTC(2026, 11, 5, 15); // Dec 5 2026
describe('ageOf', () => {
  it('works out today\'s age from the DOB, not the stored age', () => {
    expect(ageOf('Age 60 (DOB 7/27/1953); Address: 1 Main St', now)).toEqual({ years: 73, dob: '7/27/1953', exact: true });
  });
  it('birthday later this year is not counted yet', () => {
    expect(ageOf('DOB 12/20/1991', now)?.years).toBe(34);
    expect(ageOf('DOB 12/5/1991', now)?.years).toBe(35);
  });
  it('falls back to a plain Age', () => {
    expect(ageOf('Age 58; Address: 2 Oak Rd', now)).toEqual({ years: 58, dob: null, exact: false });
  });
  it('nothing to go on', () => {
    expect(ageOf('Child Safe Kit card (school) – no DOB/beneficiary', now)).toBeNull();
    expect(ageOf('', now)).toBeNull();
  });
});
