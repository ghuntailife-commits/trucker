// Demo "From our team" cards (made-up numbers, for the demo app only).
import { emptyKnowledge, type Knowledge } from './knowledge';

export function demoKnowledge(now: number): Knowledge {
  const ev = 'Demo: counted from 36 made-up presentations';
  return { ...emptyKnowledge(), updatedAt: now - 2 * 86_400_000, cards: [
    { id: 'team-bring-the-spouse', origin: 'team', topic: 'Bring the spouse', number: '58% vs 24% close rate', addedAt: now - 2 * 86_400_000, updatedAt: now - 2 * 86_400_000, evidence: ev, sources: [],
      what: 'Presentations with a spouse or partner on closed 7 of 12 times (58%), against 6 of 24 (24%) without. Early numbers, but the gap is big.',
      try: 'When you book, ask: "Will your wife be able to join us? These decisions usually involve both of you."' },
    { id: 'team-ask-for-it', origin: 'team', topic: 'Ask for it', number: '13 of 13 sales asked', addedAt: now - 9 * 86_400_000, updatedAt: now - 2 * 86_400_000, evidence: ev, sources: [],
      what: 'Every sold presentation had a clear ask for the sale. Of the 23 that did not sell, 9 never had a clear ask.',
      try: 'After the plans, ask plainly: "Which of these makes the most sense for your family?" Then stop and wait.' },
  ] };
}
