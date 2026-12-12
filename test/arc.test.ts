// Ask ARC search. The passages are made up.
import { describe, it, expect } from 'vitest';
import { buildIndex, retrieve, citedIn, terms, chunk } from '../src/arc/kb';

const docs = [
  { title: 'Life Insurance Underwriting: Automatic Trial List', text: 'All applicants who have the following will be automatically trialed.\nDiabetes on insulin: automatic trial, requires the Diabetic questionnaire.\nStroke within 2 years: trial.' },
  { title: 'Height & Weight Auto Decline Sheet', text: 'A man 5 ft 9 in over 260 pounds is an automatic decline.' },
  { title: '2026 Presidents Club', text: 'Qualify with 150,000 net ALP in the year.' },
];
describe('ARC search', () => {
  const ix = buildIndex(docs);
  it('finds the trial rule for insulin first', () => { expect(retrieve(ix, 'is an application trialed if they take insulin?')[0].title).toMatch(/Trial List/); });
  it('finds height and weight', () => { expect(retrieve(ix, 'weight limit 5 9 man')[0].title).toMatch(/Height/); });
  it('stems words', () => { expect(terms('trialed trials')).toEqual(['trial', 'trial']); });
  it('reads citations', () => { expect(citedIn('Trial [1]. Needs the form [1, 3] [9]', 3)).toEqual([1, 3]); });
  it('cuts long text into passages', () => { expect(chunk([{ title: 't', text: Array(50).fill('x'.repeat(100)).join('\n') }]).length).toBeGreaterThan(2); });
});
