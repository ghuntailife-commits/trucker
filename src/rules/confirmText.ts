// A contact texting back to confirm their appointment (George, 2026-12-02: "if someone confirms via text their event
// is changed to confirmed in the dispatch calendar"). Plain words only: a "yes", "confirmed", "see you then", a thumbs
// up, or an iPhone "Liked"/"Loved" on our text. Anything that sounds like a change ("can we do 5", "cancel",
// "can't") is left for the agent. Pure, tested in test/confirmText.test.ts.
import { tagKind } from './tags';
import type { Contact } from './types';

const YES = /^(y|ya|yes+|yea+h?|yep|yup|yessir|sure|ok(ay)?|k|kk|confirm(ed)?|i confirm|correct|that works|works( for me)?|sounds (good|great)|perfect|see (you|ya) (then|tomorrow|tonight|soon)|i'?ll be (there|ready|available)|will do|got it|👍|✅|👌)\b/i;
const REACTION = /^(liked|loved|emphasized|laughed at) [“"]/i;
const CHANGE = /\b(no|not|can'?t|cannot|won'?t|reschedul|cancel|change|move|later|earlier|instead|busy|another (day|time)|different|what time|\?)/i;

/** True when a text reads as "yes, I'll be there". */
export function isConfirmText(text: string): boolean {
  const t = String(text ?? '').trim().replace(/^["“]|["”]$/g, '').trim();
  if (!t || t.length > 160) return false;
  if (REACTION.test(t)) return /^(liked|loved|emphasized) /i.test(t);   // a heart or thumbs on our reminder
  const bare = t.replace(/[!.\s]+$/g, '');
  if (CHANGE.test(bare.replace(/^yes[,!. ]+/i, '').replace(/^(ok|okay|sure)[,!. ]+/i, ''))) return false;
  return YES.test(bare) || /^[👍✅👌🙏]+$/u.test(bare);
}

/** The contact's appointment a confirming text applies to: booked, still ahead (or started under 2 hours ago), not confirmed yet. */
export function confirmsAppt(c: Pick<Contact, 'tag' | 'callAt' | 'confirmedAt'>, text: string, now: number): boolean {
  return tagKind(c.tag) === 'scheduled' && c.callAt != null && c.callAt > now - 2 * 3_600_000 && c.callAt < now + 14 * 86_400_000
    && !(c.confirmedAt != null && c.confirmedAt > now - 14 * 86_400_000) && isConfirmText(text);
}
