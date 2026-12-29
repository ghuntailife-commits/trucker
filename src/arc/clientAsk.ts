// Ask Spotter about a client (George, 2026-12-23): "spotter should host all of the knowledge of every transcript that is
// loaded into dispatch from client presentations". Spotter now answers questions about what a client said (coverage
// amounts, premium, draft date, doctor, medications, beneficiaries, bank) from that client's presentations, calls and
// notes, the same reader the Coaching tab's "Ask your calls" used (src/coach/ask.ts, /api/coach/ask). Underwriting and
// sales questions still go to the guides (src/arc/kb.ts), with the client's calls as background only.
// This file decides which of the two a question is. Pure, tested in test/clientAsk.test.ts.
import type { Contact } from '../rules/types';
import { contactsInQuestion } from '../coach/ask';
import { aboutMySelling, namesInQuestion } from '../coach/intent';
import { forPatterns } from '../coach/letters';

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
  const t = forPatterns(q).trim();
  if (COACH.test(t)) return 'guides';
  if (SAID.test(t)) return 'facts';
  if (GUIDE.test(t)) return 'guides';
  return 'facts';
}

/** True when the question leans on the client the chat was last about ("what about her husband?"). */
export const followsUp = (q: string) => PRONOUN.test(forPatterns(q));

/** Could this be about a client nobody picked (the admin's whole team)? A fact question that isn't a rule question. */
export const looksLikeClientFact = (q: string) => {
  const t = forPatterns(q);
  return !COACH.test(t) && (SAID.test(t) || (FACT.test(t) && !GUIDE.test(t)));
};
/** The question asks for something on file about the client, whatever else it asks. */
const asksFact = (q: string) => FACT.test(forPatterns(q));

/** Coach chat (2026-12-24, corrected 12-29): a question that names one of the agent's clients and asks what is on file
 * about them goes to Spotter. Questions about the agent's own selling stay with the coach, client named or not
 * ("How was my opening with Maria?"), and so do rules and rebuttals. Capital letters don't matter. */
export function isClientQuestion(q: string, contacts: Contact[], agentId: string): boolean {
  if (!contacts.length || routeQuestion(q, true) !== 'facts' || aboutMySelling(q, asksFact(q))) return false;
  // in lower case, so names that are also words (Will, Mark, May) count only where a name fits
  return contactsInQuestion(q.toLowerCase(), contacts.map(c => ({ contact: c, agentId }))).length > 0;
}

/** The same for an admin or manager, whose question may be about another agent's client, so nobody here to match the
 * name against: a fact question with a word where a name goes ("what is dana's premium?"). Spotter looks the client up,
 * within what the server allows. "How much premium did I sell in December?" names nobody. */
export const namesClientFact = (q: string) => looksLikeClientFact(q) && !aboutMySelling(q, asksFact(q)) && namesInQuestion(q).length > 0;
