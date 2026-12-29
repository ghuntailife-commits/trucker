import { describe, expect, it } from 'vitest';
import type { Contact } from '../src/rules/types';
import { followsUp, isClientQuestion, namesClientFact, routeQuestion } from '../src/arc/clientAsk';
import { contactsInQuestion, isQuestion } from '../src/coach/ask';
import { namesInQuestion } from '../src/coach/intent';

// Codex's second look at C2 on #72 (2026-12-29): names with letters outside a–z. Fictional people. Each sentence is
// tried in four capitalizations, with é as one character (NFC) and as e plus an accent (NFD), and with ' and ’.
const person = (first: string, last = 'Testperson') => ({ id: first, first, last, phone: '' }) as unknown as Contact;
const mixed = (s: string) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('');
const ways = (q: string) => [...new Set([q, q.toLowerCase(), q.toUpperCase(), mixed(q)].flatMap(x => [x, x.replace(/'/g, '’')]).flatMap(x => [x.normalize('NFC'), x.normalize('NFD')]))];
const bare = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036F]/g, '');

const NAMES = ['José', 'María', 'Andrés', 'Dána', 'Ana-María', "O'Brien", "D'Angelo", "D'Ángelo", 'Zoë', 'Núñez', 'Éric', 'Łukasz', 'Søren', 'Đức', 'Nguyễn', 'François', 'Jürgen', 'İbrahim', 'Мария', 'Γιώργος'];
const FACTS = ["What is NAME's premium?", "NAME's draft date?", 'What did NAME say about the price?', 'Did NAME mention a spouse?', 'How much is the premium for NAME?',
  'What medications is NAME taking?', 'NAME draft date?', "Who is NAME's doctor?", 'What premium did I quote NAME?'];
const SELLING = ['How was my opening with NAME?', 'How could I have improved my close with NAME?', 'Where did I lose NAME?', 'Did I talk too much with NAME?',
  'How did I explain the premium to NAME?', "Did I handle NAME's price objection well?", "Why didn't NAME buy from me?", 'What do I say to NAME about the price?'];

describe.each(NAMES)('%s', n => {
  const own = [person(n)], plainOwn = [person(bare(n))], nfd = [person(n.normalize('NFD'))];
  it('client facts go to Spotter for a manager with no such contact', () => {
    for (const q of FACTS) for (const x of ways(q.replace('NAME', n))) expect(namesClientFact(x), x).toBe(true);
  });
  it("client facts go to Spotter for an agent's own contact, saved with or without the accent", () => {
    for (const q of FACTS) for (const typed of [n, bare(n)]) for (const x of ways(q.replace('NAME', typed)))
      for (const book of [own, plainOwn, nfd]) expect(isClientQuestion(x, book, 'me'), `${x} / ${book[0].first}`).toBe(true);
  });
  it("the agent's own selling stays with the coach", () => {
    for (const q of SELLING) for (const x of ways(q.replace('NAME', n))) {
      expect(namesClientFact(x), x).toBe(false);
      expect(isClientQuestion(x, own, 'me'), x).toBe(false);
    }
  });
  it('Spotter finds the contact, and only that one', () => {
    const book = [person('Marcus', 'Bell'), ...own, person('Tina', 'Reyes')].map(contact => ({ contact, agentId: 'me' }));
    for (const x of ways(`What is ${n}'s premium?`)) expect(contactsInQuestion(x, book).map(p => p.contact.first), x).toEqual([n]);
  });
});

describe('accented names that look like English words without the accent', () => {
  const book = [person('Thế', 'Đỗ'), person('Mỹ', 'Tô')].map(contact => ({ contact, agentId: 'me' }));
  it("don't match the English word", () => {
    for (const q of ['What is the premium I do need?', 'What is my premium?', 'How do I explain the draft date to my client?']) for (const x of ways(q)) {
      expect(contactsInQuestion(x, book), x).toEqual([]);
      expect(namesClientFact(x), x).toBe(false);
    }
  });
  it('are still found by name', () => {
    for (const x of ways("What is Thế's premium?")) { expect(contactsInQuestion(x, book).map(p => p.contact.first), x).toEqual(['Thế']); expect(namesClientFact(x), x).toBe(true); }
    for (const x of ways("What is Mỹ's premium?")) expect(contactsInQuestion(x, book).map(p => p.contact.first), x).toEqual(['Mỹ']);
  });
  it('and accented English words are not names', () => {
    for (const q of ['Is the fiancé covered?', "What is the fiancée's premium?", 'Is my résumé on file for the job?']) for (const x of ways(q)) expect(namesInQuestion(x), x).toEqual([]);
  });
});

describe('names of more than one word', () => {
  it('two and three part names, for a manager with no such contact', () => {
    for (const n of ['María José Ortíz', 'Maria Jose Ortiz', 'José Núñez', 'Siân O’Neil']) for (const q of FACTS) for (const x of ways(q.replace('NAME', n))) expect(namesClientFact(x), x).toBe(true);
  });
  it('three words after "do" or "did" can end in a verb', () => {
    for (const x of ways('How much premium do top sellers write?')) expect(namesInQuestion(x), x).toEqual([]);
    for (const x of ways('Who is María José Ortíz?')) expect(namesInQuestion(x), x).toEqual(['maria', 'jose', 'ortiz']);
  });
  it('a hyphen or a space, whichever way it is saved', () => {
    for (const saved of ['Ana-María', 'Ana María', 'Ana Maria']) for (const typed of ['Ana-María', 'Ana María', 'ana maria', 'Ana‑María']) for (const x of ways(`Who is ${typed}'s doctor?`)) {
      const found = contactsInQuestion(x, [person(saved), person('Anabel')].map(contact => ({ contact, agentId: 'me' })));
      expect(found.map(p => p.contact.first), `${x} / ${saved}`).toEqual([saved]);
    }
  });
  it('José and Jose on one list: Spotter asks which', () => {
    const two = [person('José', 'Ruiz'), person('Jose', 'Diaz')].map(contact => ({ contact, agentId: 'me' }));
    for (const x of ways("What is José's premium?")) expect(contactsInQuestion(x, two), x).toHaveLength(2);
    for (const x of ways("What is Jose Ruiz's premium?")) expect(contactsInQuestion(x, two).map(p => p.contact.last), x).toEqual(['Ruiz']);
  });
});

describe('word endings beside an accent', () => {
  it("part of a name isn't taken for a word", () => {
    for (const x of ways('Isós Bell')) expect(isQuestion(x), x).toBe(false);          // "is" + ós
    for (const x of ways('What about Heó?')) expect(followsUp(x), x).toBe(false);      // "he" + ó
    for (const x of ways('Dobíe Ríosaid')) expect(namesClientFact(x), x).toBe(false);  // í + "osaid"
    for (const x of ways('Will José be trialed?')) expect(routeQuestion(x, true), x).toBe('guides');
  });
});

describe('Codex\'s six sentences and the documented limits, unchanged', () => {
  const book = [person('Maria')];
  const at = (q: string) => ({ own: isClientQuestion(q, book, 'me'), team: namesClientFact(q) });
  it.each([
    ['How was my opening with Maria?', false, false], ['How could I have improved my close with Maria?', false, false],
    ["Dana's draft date?", false, true], ["what is dana's premium?", false, true], ["DANA's premium?", false, true],
    ['How much premium did I sell in December?', false, false],
    // documented limits: with Maria in the agent's book the first two open Spotter; the last two stay in Coach
    ["How did Maria's call go?", true, false], ["How was Maria's presentation?", true, false],
    ['Did Dana sign?', false, false], ["What was Maria's objection?", false, false],
  ] as [string, boolean, boolean][])('%s', (q, own, team) => {
    for (const x of [q, q.toLowerCase(), q.toUpperCase()]) expect(at(x), x).toEqual({ own, team });
  });
});
