// Hung up stays in the agent's working views; Not interested doesn't (George, 2026-12-21). Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact } from './helpers';
import { inView, nextStep } from '../app/ui/contactsNext';
import { TAGS } from '../src/rules/tags';

const ctx = { onToday: new Set<string>(), lost: new Map(), now: Date.UTC(2026, 11, 21, 20) };
describe('Contacts views for Hung up and Not interested', () => {
  it('Hung up is active and working, with a retry next step', () => {
    const c = contact({ tag: TAGS.notInterested, dials: 3 });
    expect(inView('active', c, ctx)).toBe(true);
    expect(inView('working', c, ctx)).toBe(true);
    expect(nextStep(c, undefined, ctx.now)).toMatch(/retry/);
  });
  it('Not interested is not active', () => {
    const c = contact({ tag: TAGS.saidNo, dials: 3 });
    expect(inView('active', c, ctx)).toBe(false);
    expect(inView('notint', c, ctx)).toBe(true);
  });
});
