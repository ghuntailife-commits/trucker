import { describe, expect, it } from 'vitest';
import type { Contact } from '../src/rules/types';
import { isClientQuestion, namesClientFact } from '../src/arc/clientAsk';
import { contactsInQuestion } from '../src/coach/ask';

// Codex's C1 and C2 on #72 (2026-12-29). Fictional people. Every sentence is tried as typed, all lower case and all
// capitals: how it is typed must never change where it goes.
const person = (id: string, first: string, last: string) => ({ id, first, last, phone: '' }) as unknown as Contact;
const BOOK = [person('1', 'Maria', 'Lopez'), person('2', 'Will', 'Harper'), person('3', 'Mark', 'Dunn'), person('4', 'April', 'Stone')];
const cases = (q: string) => [q, q.toLowerCase(), q.toUpperCase()];
const mine = (q: string) => isClientQuestion(q, BOOK, 'me');

/** The agent's own selling, a client named. NAME is swapped for someone in the book, and for someone who isn't. */
const PERFORMANCE = [
  'How was my opening with NAME?', 'How could I have improved my close with NAME?', 'How did I do with NAME?', 'How did my presentation with NAME go?',
  'Where did I lose NAME?', 'Why did I lose NAME?', 'Rate my close with NAME', 'Grade my presentation with NAME.', 'Did I talk too much with NAME?',
  'Was I too pushy with NAME?', 'What should I have said to NAME?', 'What could I have done better with NAME?', 'Did I build enough rapport with NAME?',
  'Was my tone okay with NAME?', 'What did I do wrong with NAME?', 'Give me feedback on my call with NAME', 'How can I improve my pitch for NAME?',
  'Did I rush the close with NAME?', 'What was my talk time with NAME?', 'Did I ask NAME for the sale?', 'How was my pace with NAME?',
  'How did I handle the price objection with NAME?', 'What would you have done differently with NAME?', 'Critique my opening with NAME',
  'How well did I explain the coverage to NAME?', 'How did I explain the premium to NAME?', 'Did I explain the draft date clearly enough to NAME?',
  'How should I have presented the premium to NAME?', "What's wrong with my close with NAME?", 'Help me close NAME', 'Was my explanation of the premium clear to NAME?',
  "How'd I do with NAME?",
  "How was the opening I used with NAME?",
  "How was my NAME call?",
  "Did my opening with NAME work?",
  "What went wrong with NAME?",
  "What went wrong on my call with NAME?",
  "Where could I have been stronger with NAME?",
  "Why didn't NAME buy from me?",
  "What did I miss with NAME?",
  "Was I assumptive enough when I asked NAME for the draft date?",
  "Did I handle NAME's price objection well?",
  "Did I answer NAME's questions well?",
  "Tell me how I did with NAME",
  "Can you review my presentation with NAME?",
  "How can I be better with clients like NAME?",
  "What should I work on after my call with NAME?",
  "Did I sound confident with NAME?",
  "Did I ask for the bank info too early with NAME?",
  "How was my rapport with NAME lopez?",
  "what do you think of my close with NAME",
  "How do I follow up with NAME?",
  "Am I too soft on NAME?",
  "did i go over the coverage too fast with NAME?",
  "Should I have offered NAME a lower premium?",
  "What can I learn from my call with NAME?",
  "How long did I talk with NAME?",
  "my opening with NAME, how was it?",
  "What were my strengths with NAME?",
  "Break down my presentation with NAME",
  "What stage did I lose NAME at?",
  "How do I get NAME to commit to a draft date?",
  "How would you close NAME?",
  "where did i mess up with NAME?", "How was I with NAME?", "What score would you give my presentation with NAME?", "Did I pressure NAME too much?",
];
/** What is on file or was said about a client. */
const FACTS = [
  "NAME's draft date?", "What is NAME's premium?", "What's NAME's draft date?", "Who is NAME's doctor?", 'What medications is NAME taking?',
  'What did NAME say about the price?', 'Did NAME mention a spouse?', "When is NAME's callback?", "Who are NAME's beneficiaries?", 'Which plan did NAME pick?',
  'How much is the premium for NAME?', 'What bank does NAME use?', "What premium did I quote NAME?", 'What did NAME say about my opening?', 'NAME draft date?',
  "How do I find NAME's draft date?", "Can you tell me NAME's premium?",
  "When does NAME's policy draft?",
  "What did NAME say her doctor's name was?",
  "is NAME on any medications",
  "did i get NAME's bank info?",
  "what coverage did NAME want",
  "who did NAME list as beneficiary",
  "What did I quote NAME for the premium?",
  "What plan did I sell NAME?",
  "does NAME smoke",
  "What does NAME do for work? she said it",
  "NAME's kids names",
  "What medications did NAME tell me about on my last call?",
  "Did NAME say she liked my presentation?",
  "How many kids did NAME mention?",
  "remind me of NAME's draft date",
  "how old did NAME say she is?",
  "Is NAME's draft on the 3rd?",
  "What day did NAME want her draft?",
  "Did I tell NAME her draft date?",
  "how much coverage did NAME get",
  "What's the draft date for NAME Lopez?",
  "NAME's meds",
  "which bank is NAME with?", "what date is NAME's draft", "What did NAME say when I asked about her doctor?",
];
/** Nobody's client in particular: totals, rules, months, companies. */
const NOBODY = [
  'How much premium did I sell in December?', 'How much premium did I sell in May?', 'What was my premium in April?', 'How much premium did I write last week?',
  'How much premium did the team sell in June?', 'What is my average premium?', 'What was my best month for premium?', "What was December's premium?",
  'How many callbacks do I have on Monday?', 'How many policies have I sold since Thanksgiving?', 'What do clients say about Globe Life?',
  'When should I ask for the draft date?', 'How do I explain the premium?', 'What do I say when they ask about the premium?', 'What premium should I start with?',
  'Which plan should I show first?', 'How many appointments did I set in January?', 'How do I bring up the beneficiary?', 'What did the client say about the price?',
  'How do I ask a trucker about his medications?', 'What is a good draft date?',
  "What's the best draft date to offer?",
  "Which medications are an automatic trial?",
  "How much premium did I write in Q4?",
  "How much coverage should a trucker have?",
  "what does the accident policy cost monthly",
  "How much premium do top sellers write?",
  "Did I sell more premium in November than October?",
  "What's my monthly premium goal?",
  "who is the top agent for premium",
  "How do I explain cash value to a skeptical husband?",
  "What do I say when the spouse asks about the premium?",
  "How many people said no last week?",
  "Do truckers usually mention doctors?",
  "How many sold presentations did I have?",
  "What did Austin sell this week?",
  "How much premium did Gracie sell in December?",
  "How many policies did Victor sign last month?",
  "when should I talk about beneficiaries",
  "Is Ozempic a problem for coverage?",
  "How much is the Freedom of Choice premium?",
  "Does Medicare cover funeral costs?",
  "How much premium did I sell between Halloween and Christmas?", "how many sales did i close in november", "which plan did most truckers pick",
];

describe('Coach or Spotter: the agent\'s own selling stays with the coach (C1)', () => {
  it.each(PERFORMANCE)('%s', q => {
    for (const x of cases(q.replace('NAME', 'Maria'))) expect(mine(x), x).toBe(false);
    for (const x of cases(q.replace('NAME', 'Dana'))) expect(namesClientFact(x), x).toBe(false);
  });
});

describe('Coach or Spotter: client facts go to Spotter however they are typed (C1, C2)', () => {
  it.each(FACTS)('%s', q => {
    for (const x of cases(q.replace('NAME', 'Maria'))) expect(mine(x), x).toBe(true);
    for (const n of ['Dana', 'Maria', 'Dana Whitfield', "O'Neil", 'Jean-Luc']) for (const x of cases(q.replace('NAME', n))) expect(namesClientFact(x), x).toBe(true);
  });
  it('curly apostrophes, the way phones type them', () => {
    for (const x of cases('Dana’s draft date?')) expect(namesClientFact(x), x).toBe(true);
  });
  it('names that are also words or months', () => {
    for (const q of ["What is Will's premium?", "Who is Mark's doctor?", "What is April's draft date?", "Who is April's doctor?"]) for (const x of cases(q)) {
      expect(mine(x), x).toBe(true); expect(namesClientFact(x), x).toBe(true);
    }
  });
});

describe('Coach or Spotter: a question that names nobody stays with the coach (C2)', () => {
  it.each(NOBODY)('%s', q => {
    for (const x of cases(q)) { expect(namesClientFact(x), x).toBe(false); expect(mine(x), x).toBe(false); }
  });
});

describe('Coach or Spotter: a month that is also a name', () => {
  it("is the month where a month fits, even with a client of that name", () => {
    for (const x of cases("What was April's premium?")) { expect(namesClientFact(x), x).toBe(false); expect(mine(x), x).toBe(false); }
  });
});

describe('Spotter finds the same client however the name is typed', () => {
  const ids = (q: string) => contactsInQuestion(q, BOOK.map(contact => ({ contact, agentId: 'me' }))).map(p => p.contact.id);
  it('a possessive counts without its capital', () => {
    expect(ids("what is maria's premium?")).toEqual(['1']);
    expect(ids("what is will's premium?")).toEqual(['2']);
    expect(ids('did mark say who his doctor is?')).toEqual(['3']);
    expect(ids('will they be trialed?')).toEqual([]);
    expect(ids('WILL MARIA BE TRIALED?')).toEqual(['1']);
  });
});
