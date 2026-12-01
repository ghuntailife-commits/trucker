// Hardcard photo file names matched to contacts (made-up contacts only).
import { describe, expect, it } from 'vitest';
import { matchPhotoName } from '../src/live/hcPhotos';

const cs = [
  { id: 'a', first: 'Pat', last: 'Union', phone: '(270) 555-0141', backup: '' },
  { id: 'b', first: 'Dana', last: 'Local', phone: '(386) 555-0172', backup: '' },
  { id: 'c', first: 'Dana', last: 'Locke', phone: '', backup: '(615) 555-0193' },
];

describe('matchPhotoName', () => {
  it('matches first and last name in any order and case', () => {
    expect(matchPhotoName('Pat Union.jpg', cs)?.id).toBe('a');
    expect(matchPhotoName('union_pat-2.PNG', cs)?.id).toBe('a');
    expect(matchPhotoName('DANA LOCKE front.jpeg', cs)?.id).toBe('c');
  });
  it('matches a phone number, main or backup', () => {
    expect(matchPhotoName('2705550141.jpg', cs)?.id).toBe('a');
    expect(matchPhotoName('card 615-555-0193.jpg', cs)?.id).toBe('c');
  });
  it('does not guess when it is unclear', () => {
    expect(matchPhotoName('Dana.jpg', cs)).toBeNull();
    expect(matchPhotoName('IMG_4411.jpg', cs)).toBeNull();
  });
});
