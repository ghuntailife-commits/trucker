// View as opens that person's own sales, which can be edited, whatever the admin's own Results was last on (George, 2026-12-26).
import { describe, expect, it } from 'vitest';
import { resultsMode } from '../app/ui/resultsHub';

describe('Me or Team on Results', () => {
  it('a saved Team choice never follows you into someone else’s screen', () => {
    expect(resultsMode({ agent: 'austin', self: 'george', saved: 'team', choice: null })).toBe('me');
    expect(resultsMode({ agent: 'austin', self: 'george', saved: 'team', choice: { agent: 'george', mode: 'team' } })).toBe('me');
  });
  it('your own screen keeps the choice, also after coming back', () => {
    expect(resultsMode({ agent: 'george', self: 'george', saved: 'team', choice: null })).toBe('team');
    expect(resultsMode({ agent: 'george', self: 'george', saved: 'team', choice: { agent: 'austin', mode: 'me' } })).toBe('team');
    expect(resultsMode({ agent: 'george', self: 'george', saved: 'me', choice: { agent: 'austin', mode: 'team' } })).toBe('me');
  });
  it('a leader’s team can still be opened from their screen', () => {
    expect(resultsMode({ agent: 'austin', self: 'george', saved: 'me', choice: { agent: 'austin', mode: 'team' } })).toBe('team');
  });
});
