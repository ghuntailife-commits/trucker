// Texting through Telnyx (George, 2026-11-30, after Twilio locked the account). Same as Dispatch's Twilio texting:
// a text goes from the number the contact last heard from, replies land on the contact's notes like Quo's, and a
// text the carrier refused shows up for the agent. Needs Telnyx's 10DLC approval. Pure parts, tested in test/telnyxSms.test.ts.
import { twilioE164 } from '../twilio/twilio';
import { telnyxApi } from './server';

type P = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => twilioE164(s((v as P | undefined)?.phone_number) || s(v)) || s((v as P | undefined)?.phone_number) || s(v);

/** What a Telnyx texting error means, in plain words. */
export function telnyxSmsProblem(code: string | number | undefined, detail = ''): string {
  switch (String(code ?? '')) {
    case '40300': return 'This person texted STOP, so texts to them are blocked. They can text START to allow them again.';
    case '40001': case '40012': case '40013': return 'That number can\'t get texts (it isn\'t a valid mobile number).';
    case '40010': case '40011': case '40329': case '40330': return 'The Telnyx texting registration (10DLC) isn\'t approved for that number yet.';
    case '40002': case '40003': case '40004': return 'The phone company filtered that text as spam.';
    case '40005': case '40006': case '40008': case '40009': return 'That number can\'t get texts right now (unreachable or a landline).';
    case '40305': case '40310': case '40311': return 'That Dispatch number isn\'t set up for texting yet. Press Set up again in Settings.';
    default: return detail ? `Telnyx said: ${detail}` : 'The text did not go through.';
  }
}

/** A text someone sent to a team number, stored like Quo's so the notes read "Text from them: …". `sentAt` = Telnyx's own
 *  time for it (occurred_at): texts can arrive late or out of order. */
export function telnyxInboundRow(p: P, agent: string | null, sentAt?: string): Record<string, unknown> | null {
  const id = s(p.id); if (!id) return null;
  const media = Array.isArray(p.media) ? p.media.length : 0;
  const text = [s(p.text).trim(), media ? `[${media === 1 ? 'a picture' : `${media} pictures`}]` : ''].filter(Boolean).join(' ');
  const from = num(p.from);
  const to = Array.isArray(p.to) ? num(p.to[0]) : num(p.to);
  const sent = Math.min(...[sentAt, s(p.received_at)].map(t => Date.parse(t ?? '')).filter(Number.isFinite));   // Infinity: it didn't say
  return { id: `message.received:${id}`, agent_id: agent, type: 'message.received', call_id: null, phone: from, at: new Date(Number.isFinite(sent) ? sent : Date.now()).toISOString(), applied: false,
    payload: { source: 'twilio', carrier: 'telnyx', ...(Number.isFinite(sent) ? { timed: 'origin' } : {}), type: 'message.received', data: { object: { id, text, from, to, media: Array.isArray(p.media) ? (p.media as P[]).map(m => s(m?.url)).filter(Boolean) : [] } } } };
}

/** A text the carrier would not deliver, so the agent finds out (the screen already noted it as sent). */
export function telnyxFailedRow(p: P, agent: string | null): Record<string, unknown> | null {
  const id = s(p.id); if (!id) return null;
  const to0 = (Array.isArray(p.to) ? p.to[0] : p.to) as P | undefined;
  const status = s(to0?.status);
  if (status !== 'delivery_failed' && status !== 'sending_failed' && status !== 'delivery_unconfirmed') return null;
  if (status === 'delivery_unconfirmed') return null;   // the carrier just didn't confirm; usually delivered
  const err = (Array.isArray(p.errors) ? p.errors[0] : undefined) as P | undefined;
  return { id: `message.failed:${id}`, agent_id: agent, type: 'message.failed', call_id: null, phone: num(to0), at: new Date().toISOString(), applied: false,
    payload: { source: 'twilio', carrier: 'telnyx', type: 'message.failed', data: { object: { id, why: telnyxSmsProblem(s(err?.code), s(err?.detail) || s(err?.title)) } } } };
}

const textable = new Map<string, { at: number; ok: boolean }>();
/** Can this Telnyx number text? True only when Telnyx says it is ASSIGNED to a texting campaign (10DLC), false when it says
 *  it isn't, null when there is no clear answer. Null is never taken as yes. A yes is remembered 10 minutes, a no 2.
 *  Shape: PhoneNumberCampaign in Telnyx's own SDK (GET /10dlc/phone_number_campaigns/{phoneNumber}, not wrapped in data). */
export async function telnyxCanText(n: string, ask: (path: string) => Promise<unknown> = p => telnyxApi(p), now = Date.now()): Promise<boolean | null> {
  const was = textable.get(n);
  if (was && now - was.at < (was.ok ? 10 : 2) * 60_000) return was.ok;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const r = await Promise.race([ask(`/10dlc/phone_number_campaigns/${encodeURIComponent(n)}`), new Promise<null>(res => { timer = setTimeout(() => res(null), 3000); })])
    .catch(e => ((e as { status?: number }).status === 404 ? { phoneNumber: n, assignmentStatus: 'NONE' } : null)).finally(() => clearTimeout(timer)) as { phoneNumber?: string; assignmentStatus?: string } | null;
  if (!r?.assignmentStatus || twilioE164(r.phoneNumber ?? '') !== twilioE164(n)) return null;
  const ok = r.assignmentStatus === 'ASSIGNED';
  textable.set(n, { at: now, ok });
  return ok;
}
