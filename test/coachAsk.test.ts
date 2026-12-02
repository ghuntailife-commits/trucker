import { describe, expect, it } from 'vitest';
import { contactsInQuestion, distinctPeople, isQuestion, questionWords, readAnswer, sourcesForClaude } from '../src/coach/ask';
import type { Contact } from '../src/rules/types';

const c = (id: string, first: string, last: string, phone: string) => ({ contact: { id, first, last, phone, backup: '', notes: '', lastDialed: null } as unknown as Contact, agentId: 'test' });
const book = [c('1', 'Maria', 'Testperson', '5550100001'), c('2', 'Marcus', 'Sample', '5550100002'), c('3', 'Will', 'Example', '5550100003'),
  c('4', 'Maria', 'Other', '5550100004'), c('5', 'Maria', 'Testperson', '(555) 010-0001')];

describe('Ask your calls', () => {
  it('tells questions from word searches', () => {
    expect(isQuestion("Marias doctor?")).toBe(true);
    expect(isQuestion('what medications is maria taking')).toBe(true);
    expect(isQuestion('did maria mention that she had kids')).toBe(true);
    expect(isQuestion('lisinopril')).toBe(false);
    expect(isQuestion('dr patel')).toBe(false);
  });
  it('drops possessives', () => {
    expect(questionWords("Where was Maria's doctor?").has('maria')).toBe(true);
    expect(questionWords('Marias doctor?').has('maria')).toBe(true);
  });
  it('finds the contact by first name, both people when two share it', () => {
    const p = distinctPeople(contactsInQuestion('When was maria diagnosed with diabetes?', book));
    expect(p.map(x => x.contact.id).sort()).toEqual(['1', '4']);   // 5 is the same person as 1 (same number)
  });
  it('first + last beats first name alone', () => {
    expect(contactsInQuestion('Did Maria Other say yes to blood pressure?', book).map(x => x.contact.id)).toEqual(['4']);
  });
  it('everyday words only count as names with a capital', () => {
    expect(contactsInQuestion('what will marcus say?', book).map(x => x.contact.id)).toEqual(['2']);
    expect(contactsInQuestion('Who is Will’s doctor?', book).map(x => x.contact.id)).toEqual(['3']);
  });
  it('numbers the sources and cuts long ones', () => {
    const s = sourcesForClaude([{ kind: 'pres', at: Date.UTC(2026, 10, 28, 18), label: 'A "test"', text: 'x'.repeat(100_000) }, { kind: 'call', at: 0, label: 'Call', text: 'hello' }], 50_000);
    expect(s).toContain('<source n="1" kind="presentation" date="Nov 28, 2026"');
    expect(s).toContain('<source n="2" kind="phone call"');
    expect(s.length).toBeLessThan(52_000);
  });
  it('checks the answer', () => {
    expect(readAnswer({})).toBeNull();
    expect(readAnswer({ answer: 'Dr. Lee', found: true, quotes: [{ source: 1, quote: 'Dr. Lee' }, { quote: 'no source' }] })?.quotes).toHaveLength(1);
  });
});
