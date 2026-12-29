// The opening paragraph of the "Meeting Overview & Key Points" email (George, 2026-11-29): Claude writes it from
// what was said on the presentation (the call and Meet notes) in the agent's voice, like George's own. Server only
// for meetingOpening; the prompt helpers are pure and tested in test/meetingEmail.test.ts.
import type Anthropic from '@anthropic-ai/sdk';

export const OPENING_MODEL = 'claude-sonnet-5-5';

export interface OpeningNote { at: number; source: 'call' | 'meet'; note: string }

/** Said on a call or not, these don't go in writing (Codex review of PR #85, E2). */
const NO_CLAIMS = 'Even if the notes say it, never write how fast a claim or benefit pays, that a payout is guaranteed or tax-free, or what share of term policies pay out.';

const SYSTEM = `You write the opening paragraph of a follow-up email a Globe Life (American Income Life) agent sends after presenting life insurance to a union member.
The email continues with fixed sections (Freedom of Choice certificate, term vs whole life, coverage options), so the opening only covers the person and the meeting.
Write 3 to 5 sentences, first person, warm and plain, in the agent's voice, like this one the agent wrote:
"It was great meeting with you earlier! I completely understand wanting to take your time to consider this investment. Please keep in mind that the coverage amount and your premium payment are almost entirely customizable. We will be able to find a plan that makes sense for you! Starting at your age with a whole life policy is exactly what this sort of product was designed for, you lock in a super low rate and build out an investment for yourself over your adult life."
Use only what the notes say: their situation, what they cared about, what held them back, what was agreed. Never invent an age, a family member, an amount or a promise. ${NO_CLAIMS} No greeting line (the email already starts "Good evening Name,"), no sign-off, no lists, no quote marks around it.
Do not end with "Below is a summary of our discussion" (the email adds it). Answer with the paragraph only.`;

/** The notes Claude reads, newest first, capped so one email stays cheap. */
export function openingInput(o: { first: string; notes: OpeningNote[]; contactText: string; hint: string; tz?: string }): string {
  const day = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: o.tz ?? 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' }).format(t);
  const notes = [...o.notes].sort((a, b) => b.at - a.at).slice(0, 6)
    .map(n => `[${day(n.at)} · ${n.source === 'meet' ? 'Google Meet presentation' : 'phone call'}]\n${n.note.trim().slice(0, 4000)}`).join('\n\n');
  return [`Client first name: ${o.first.trim() || 'unknown'}`,
    o.hint.trim() && `What the agent wants in it: ${o.hint.trim().slice(0, 600)}`,
    notes && `Notes from the calls and presentation (Claude's summaries of the transcripts):\n${notes}`,
    o.contactText.trim() && `The contact's record:\n${o.contactText.trim().slice(0, 4000)}`].filter(Boolean).join('\n\n');
}

/** Nothing worth sending to Claude: no notes, no record facts, no hint. */
export const nothingToGoOn = (o: { notes: OpeningNote[]; contactText: string; hint: string }) =>
  !o.notes.some(n => n.note.trim()) && o.contactText.trim().length < 40 && !o.hint.trim();

/** Strips what the model sometimes adds anyway. */
export function cleanOpening(s: string): string {
  return s.trim().replace(/^["“]|["”]$/g, '').replace(/^(good (morning|afternoon|evening)|hi|hello|hey)[^,\n]*,\s*/i, '')
    .replace(/\s*below is a summary of our discussion:?\s*$/i, '').replace(/\s*\n+\s*/g, ' ').trim();
}

export type OpeningKind = 'meeting' | 'sale' | 'nosale';
// For the policy summary and no-cost benefits emails (George, 2026-11-29: "if a transcription exists for any
// contact being sent an email, use an AI generated tailored opening paragraph").
const SHORT = `You write the first 2 or 3 sentences of a follow-up email a Globe Life (American Income Life) agent sends to a union member.
Start with "It was great meeting with you" or "Thank you for taking the time" (pick the one that fits), then one or two sentences tied to something personal from the notes (their family, their work, what they cared about). First person, warm, plain.
Use only what the notes say. Never invent a family member, an amount or a promise. ${NO_CLAIMS} No greeting line, no sign-off, no lists, no quote marks. Answer with the sentences only.`;
const KIND_NOTE: Record<Exclude<OpeningKind, 'meeting'>, string> = {
  sale: 'They just bought a whole life policy. Congratulate the decision in terms of what they said they wanted to protect. The email continues with "You are in full control of this policy..." and the policy details, so do not repeat those or mention prices.',
  nosale: 'They did not buy anything. Do not mention buying, prices or a sale, and no pressure. The email continues with "As a member in good standing with your union, you have several no-cost benefits...", so do not mention the benefits yourself.',
};
const systemFor = (k: OpeningKind) => (k === 'meeting' ? SYSTEM : `${SHORT}
${KIND_NOTE[k]}`);

export async function meetingOpening(client: Anthropic, input: string, kind: OpeningKind = 'meeting'): Promise<string | null> {
  const r = await client.messages.create({ model: OPENING_MODEL, max_tokens: 1200, output_config: { effort: 'low' }, system: systemFor(kind),
    messages: [{ role: 'user', content: input }] });
  const text = r.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join(' ');
  const out = cleanOpening(text);
  return out.length >= 20 ? out.slice(0, 1500) : null;
}
