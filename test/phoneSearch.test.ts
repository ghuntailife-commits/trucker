import { describe, expect, it, vi } from 'vitest';
import { matchesConversation } from '../app/ui/phone';

vi.mock('../app/ui/quo', () => ({}));
vi.mock('../src/live/hcPhotos', () => ({}));

// Made-up conversation. Phone numbers are stored as 10 digits.
const convo = { phone: '3055550101', who: { name: 'Maya Monroe' }, msgs: [{ text: 'Thursday at 4 works' }, { text: 'Room 12B' }] };
const find = (q: string) => matchesConversation(convo, q);

describe('Phone conversation search', () => {
  it('matches names and message words', () => {
    expect(find('  MONROE ')).toBe(true);
    expect(find('thursday')).toBe(true);
    expect(find('Ethan')).toBe(false);
    expect(matchesConversation({ ...convo, who: null }, 'Maya')).toBe(false);
  });
  it('matches a number typed or pasted any way, including +1', () => {
    expect(find('555-0101')).toBe(true);
    expect(find('(305) 555-0101')).toBe(true);
    expect(find('+1 (305) 555-0101')).toBe(true);
    expect(find('13055550101')).toBe(true);
    expect(find('555-0123')).toBe(false);
  });
  it('keeps a blank search open and does not match digits inside words', () => {
    expect(find('   ')).toBe(true);
    expect(find('Ethan 5')).toBe(false);
    expect(find('---')).toBe(false);
    expect(find('12B')).toBe(true); // message text still found
  });
});
