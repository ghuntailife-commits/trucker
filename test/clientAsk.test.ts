import { describe, expect, it } from 'vitest';
import { followsUp, looksLikeClientFact, routeQuestion } from '../src/arc/clientAsk';

describe('Spotter client questions (src/arc/clientAsk.ts)', () => {
  it('sends what the client said and what is on file to their transcripts', () => {
    for (const q of ["What's Maria's draft date?", 'What coverage amount did Maria pick?', 'Who is her doctor?', 'What medications is Maria taking?',
      'Who are the beneficiaries?', 'What bank does she use?', 'How much is the monthly premium?', 'What did Maria say about her diabetes?',
      'Did she mention being trialed before?', 'Maria Lopez?'])
      expect(routeQuestion(q, true), q).toBe('facts');
  });
  it('keeps rule, decision and sales questions on the guides', () => {
    for (const q of ['Will Maria be trialed?', 'Which questionnaire does Maria need?', 'Will she qualify with her meds?', 'Can I add the Cancer Detection Rider for Maria?',
      'What do I say if Maria wants to think about it?', 'Is Maria approved or declined at 5\'9 245?'])
      expect(routeQuestion(q, true), q).toBe('guides');
  });
  it('never goes to transcripts without a client', () => {
    expect(routeQuestion("What's the draft date?", false)).toBe('guides');
  });
  it('spots a follow-up about the same client', () => {
    expect(followsUp('Who is her doctor?')).toBe(true);
    expect(followsUp('What does the Cancer Detection Rider pay?')).toBe(false);
  });
  it('tells an unpicked client fact question from a rule question', () => {
    expect(looksLikeClientFact("What is Maria Lopez's draft date?")).toBe(true);
    expect(looksLikeClientFact('What did Jose say about his kids?')).toBe(true);
    expect(looksLikeClientFact('Is an application trialed if they take insulin?')).toBe(false);
    expect(looksLikeClientFact('How do chargebacks hit my ledger?')).toBe(false);
  });
});
