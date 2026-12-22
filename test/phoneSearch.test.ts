import { describe, expect, it, vi } from 'vitest';
import { matchesConversation } from '../app/ui/phone';

vi.mock('../app/ui/quo', () => ({}));
vi.mock('../src/live/hcPhotos', () => ({}));

describe('Phone conversation search', () => {
  const find = (q: string) => matchesConversation('Maya Monroe', '3055550101', q);
  it('filters names without matching every phone', () => {
    expect(find('  MONROE ')).toBe(true);
    expect(find('Ethan')).toBe(false);
    expect(matchesConversation(undefined, '3055550101', 'Maya')).toBe(false);
  });
  it('accepts partial and formatted numbers including a US prefix', () => {
    expect(find('555-0101')).toBe(true);
    expect(find('+1 (305) 555-0101')).toBe(true);
    expect(find('555-0123')).toBe(false);
  });
  it('keeps a blank search open and rejects unrelated text with a digit', () => {
    expect(find('   ')).toBe(true);
    expect(find('Ethan 5')).toBe(false);
    expect(find('---')).toBe(false);
  });
});
