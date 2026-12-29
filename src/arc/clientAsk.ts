// Ask Spotter about a client (George, 2026-12-23): "spotter should host all of the knowledge of every transcript that is
// loaded into dispatch from client presentations". Spotter now answers questions about what a client said (coverage
// amounts, premium, draft date, doctor, medications, beneficiaries, bank) from that client's presentations, calls and
// notes, the same reader the Coaching tab's "Ask your calls" used (src/coach/ask.ts, /api/coach/ask). Underwriting and
// sales questions still go to the guides (src/arc/kb.ts), with the client's calls as background only.
// This file decides which of the two a question is. Pure, tested in test/clientAsk.test.ts.
import type { Contact } from '../rules/types';
import { contactsInQuestion, distinctPeople } from '../coach/ask';

/** "What did she say…": always about the transcripts, whatever else the question names. */
const SAID = /\b(say|said|says|tell|told|mention(?:ed)?|talk(?:ed)? about|brought up)\b/i;
/** Words that ask what is on file about the client. */
const FACT = /\b(name of|who (?:is|was|are)|doctor|dr\.?|physician|clinic|hospital|pharmacy|medications?|meds|pills?|prescri\w*|taking|takes|draft|drafts|drafted|premium|monthly|payment|pay date|paid|bank|routing|account|coverage|covered for|face amount|how much (?:coverage|insurance|life|did)|beneficiar\w*|spouse|wife|husband|kids|children|son|daughter|email|address|birthday|born|dob|date of birth|age|height|weight|weigh|job|work(?:s|ed)? (?:at|for)|employer|union|smoke[sr]?|tobacco|vape|policy number|policy #|sold|bought|signed|plan did|which plan|what plan|callback|call back|appointment)\b/i;
/** Words that ask for a rule, a decision or a rebuttal: the guides answer these. */
const GUIDE = /\b(trial(?:ed|s)?|declin\w*|qualif\w*|approv\w*|underwrit\w*|eligible|accept(?:ed|able)?|standard|rated|rider|riders|questionnaires? (?:do i|should|does|to)|which questionnaire|what questionnaire|build chart|rebut\w*|objection|what do i say|how do i (?:handle|close|answer|respond)|close (?:him|her|them)|commission|chargeback|bonus|rule|allowed|can i (?:write|sell|submit|offer|add)|will (?:he|she|they|\w+) (?:be|get|go))\b/i;
/** "What do I say to Maria…": the agent asks for words to say, never a transcript question. */
const COACH = /\b(what (?:do|should|can|would) i (?:say|tell)|how (?:do|should|can) i (?:say|tell|handle|close|answer|respond)|rebut\w*|objection\w*)\b/i;
/** "her", "his", "they": a follow-up about the client the chat is already on */
const PRONOUN = /\b(she|her|hers|he|him|his|they|them|their|the client|this client|client's)\b/i;

export type ClientRoute = 'facts' | 'guides';

/**
 * Where a Spotter question goes.
 * - client: a client is picked, or the question names one of the agent's contacts, or the chat is already on one
 *   and the question says "her"/"his"/"their".
 * Without a client every question goes to the guides. With one, "what did she say…" always goes to the client's
 * transcripts; a rule question ("Will Maria be trialed?", "Which questionnaire does she need?") goes to the guides
 * (which still read the client's calls as background); anything else ("What's Maria's draft date?", "Who is her
 * doctor?") goes to the transcripts.
 */
export function routeQuestion(q: string, client: boolean): ClientRoute {
  if (!client) return 'guides';
  const t = q.trim();
  if (COACH.test(t)) return 'guides';
  if (SAID.test(t)) return 'facts';
  if (GUIDE.test(t)) return 'guides';
  return 'facts';
}

/** True when the question leans on the client the chat was last about ("what about her husband?"). */
export const followsUp = (q: string) => PRONOUN.test(q);

/** Could this be about a client nobody picked (the admin's whole team)? A fact question that isn't a rule question. */
export const looksLikeClientFact = (q: string) => !COACH.test(q) && (SAID.test(q) || (FACT.test(q) && !GUIDE.test(q)));

/** Coach chat (2026-12-24): a question that names one of the agent's clients and asks what is on file about them goes
 * to Spotter; "How do I handle Maria's spouse objection?" and "How did my week go?" stay with the coach. */
export function isClientQuestion(q: string, contacts: Contact[], agentId: string): boolean {
  if (!contacts.length) return false;
  const named = distinctPeople(contactsInQuestion(q, contacts.map(c => ({ contact: c, agentId }))));
  return named.length > 0 && routeQuestion(q, true) === 'facts';
}

/** The same for an admin or manager, whose question may be about another agent's client: a fact question with a
 * capitalized name in it ("What's Maria's draft date?"). Spotter looks the client up, within what the server allows. */
export const namesClientFact = (q: string) => looksLikeClientFact(q) && /\b[A-Z][a-z]+/.test(q.trim().slice(1));
