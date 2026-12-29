import { describe, expect, it } from 'vitest';
import { isClientQuestion, namesClientFact } from '../src/arc/clientAsk';
import { STAGE_PRACTICE } from '../src/coach/library';
import { PRES_STAGES } from '../src/meet/present';
import { BENCHMARKS } from '../src/coach/benchmarks';
import type { Contact } from '../src/rules/types';

const c = (id: string, first: string, last: string) => ({ id, first, last, phone: '5550100001', backup: '', notes: '', lastDialed: null } as unknown as Contact);
const book = [c('1', 'Maria', 'Testperson'), c('2', 'Will', 'Example')];

describe('Coaching polish (2026-12-24)', () => {
  it('sends client fact questions from Coach chat to Spotter', () => {
    expect(isClientQuestion("What's Maria's draft date?", book, 'a')).toBe(true);
    expect(isClientQuestion('Did Maria Testperson say yes to blood pressure?', book, 'a')).toBe(true);
  });
  it('keeps coaching questions with the coach', () => {
    expect(isClientQuestion('How did my week go?', book, 'a')).toBe(false);
    expect(isClientQuestion('How do I handle “I need to talk to my wife”?', book, 'a')).toBe(false);
    expect(isClientQuestion('What do I say to Maria about the price?', book, 'a')).toBe(false);
    expect(isClientQuestion("What's Maria's draft date?", [], 'a')).toBe(false);
  });
  it("sends an admin's or manager's question about another agent's client to Spotter", () => {
    expect(namesClientFact("What's Dana's draft date?")).toBe(true);
    expect(namesClientFact('How did my week go?')).toBe(false);
    expect(namesClientFact('How do I handle “I need to talk to my wife”?')).toBe(false);
    expect(namesClientFact('Where am I losing presentations?')).toBe(false);
  });
  it('has a practice line for every part of the presentation', () => {
    for (const st of PRES_STAGES) expect(STAGE_PRACTICE[st]?.length).toBeGreaterThan(20);
  });
  it('has the assumptive-language card, marked as our own training', () => {
    const card = BENCHMARKS.find(b => b.id === 'assumptive');
    expect(card?.sources[0].name).toMatch(/team training/i);
    expect(new Set(BENCHMARKS.map(b => b.id)).size).toBe(BENCHMARKS.length);
  });
});
