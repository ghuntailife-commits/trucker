// Calling inside Dispatch through Telnyx, the backup to Twilio (George, 2026-11-28: Twilio's fraud team turned voice
// off, so Telnyx sits beside it behind a Settings switch). The browser is the phone (Telnyx WebRTC). A call it starts
// is "parked" at Telnyx, which asks /api/telnyx/events what to do; Dispatch picks the local number and transfers the
// call to the contact, recording it. Someone calling a team number is transferred to the agent's browser, else gets
// voicemail. Events are stored in quo_events with source 'twilio' (meaning "Dispatch"), carrier 'telnyx', so notes,
// dial counts, recordings, missed calls and coaching all work as they do for Twilio.
// Pure, tested in test/telnyx.test.ts.
import { createHmac } from 'node:crypto';

export interface TelnyxEnv { apiKey: string; publicKey: string }
export function telnyxEnv(env: Record<string, string | undefined> = process.env): TelnyxEnv | null {
  const apiKey = env.TELNYX_API_KEY?.trim(), publicKey = env.TELNYX_PUBLIC_KEY?.trim();
  return apiKey && publicKey ? { apiKey, publicKey } : null;
}
export const telnyxMissing = (env: Record<string, string | undefined> = process.env): string[] =>
  ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY'].filter(k => !env[k]?.trim());

/** Names Dispatch gives what it sets up in Telnyx, so a second "Set up" finds them instead of making more. */
export const NAMES = { profile: 'Dispatch calls', browser: 'Dispatch browser phones', numbers: 'Dispatch numbers', texts: 'Dispatch texts' } as const;

/** What a call carries between webhooks (Telnyx's client_state, base64 JSON).
 * k: oa = the agent's own leg of a call they started, ob = the contact's leg; ia = someone calling in, ib = the agent's
 * browser ringing for it; vm = voicemail. a = agent, p = the contact's number, r = auto-dial's reference, o = the other leg. */
export interface CallState { k?: 'oa' | 'ob' | 'ia' | 'ib' | 'vm' | 'fw' | 'fc'; a?: string; p?: string; r?: string; o?: string; x?: 1 }
export const packState = (s: CallState) => Buffer.from(JSON.stringify(s)).toString('base64');
export function readState(b64: string | null | undefined): CallState | null {
  if (!b64) return null;
  try { const v = JSON.parse(Buffer.from(b64, 'base64').toString('utf8')); return v && typeof v === 'object' ? v as CallState : null; } catch { return null; }
}

/** A number as +1XXXXXXXXXX, from "+16155550123", "sip:+16155550123@sip.telnyx.com" or "6155550123". Empty when it isn't one. */
export function e164(s: string | null | undefined): string {
  const user = String(s ?? '').replace(/^sips?:/i, '').split('@')[0];
  const d = user.replace(/\D/g, '');
  return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === '1' ? `+${d}` : '';
}

/** The SIP address that rings one agent's browser. */
export const sipFor = (sipUser: string) => `sip:${sipUser}@sip.telnyx.com`;

/** A link to a recording that works without signing in but can't be guessed. */
export const recKey = (secret: string, id: string) => createHmac('sha256', secret).update(`telnyx-rec:${id}`).digest('hex').slice(0, 24);

/** How a leg ended, in Twilio's words (what the screens already read). */
export function endStatus(cause: string | undefined, answered: boolean): 'answered' | 'no-answer' | 'busy' | 'failed' | 'canceled' {
  if (answered) return 'answered';
  if (cause === 'user_busy') return 'busy';
  if (cause === 'originator_cancel') return 'canceled';
  if (cause === 'not_found' || cause === 'call_rejected' || cause === 'unspecified') return 'failed';
  return 'no-answer';
}
/** The number itself could not be called (SIP 404 / 484 / 410 / 604), so the screen can mark it Bad number. */
export const badNumberCause = (sipCause: string | undefined) => /^(404|410|484|604)$/.test(String(sipCause ?? ''));

const secsBetween = (a?: string | null, b?: string | null) => {
  const x = Date.parse(a ?? ''), y = Date.parse(b ?? '');
  return Number.isFinite(x) && Number.isFinite(y) && y > x ? Math.round((y - x) / 1000) : 0;
};

/** The contact's leg of a call ended: stored like Twilio's report ("Dispatch call: 2m 03s"). */
export function completedRow(o: { leg: string; session: string; agent: string; phone: string; cause?: string; sipCause?: string; answeredAt?: string | null;
  endedAt: string; incoming?: boolean; bad?: boolean }): Record<string, unknown> {
  const secs = o.answeredAt ? secsBetween(o.answeredAt, o.endedAt) : 0;
  const status = endStatus(o.cause, !!o.answeredAt);
  return { id: `call.completed:${o.leg}`, agent_id: o.agent || null, type: 'call.completed', call_id: o.session || o.leg, phone: o.phone,
    at: o.endedAt, applied: false,
    payload: { source: 'twilio', carrier: 'telnyx', type: 'call.completed', data: { object: { id: o.leg, direction: o.incoming ? 'incoming' : 'outgoing', duration: secs, status,
      ...(o.bad && status === 'failed' ? { badNumber: true } : {}) } } } };
}

/** A recording (or voicemail) that finished, with a link that plays it in the browser. */
export function recordingRow(o: { leg: string; session: string; agent: string; phone: string; base: string; secret: string; started?: string; ended?: string; voicemail: boolean }): Record<string, unknown> {
  const url = `${o.base}/api/telnyx/rec/${encodeURIComponent(o.leg)}?k=${recKey(o.secret, o.leg)}`;
  return { id: `call.recording.completed:${o.leg}`, agent_id: o.agent || null, type: o.voicemail ? 'call.voicemail' : 'call.recording.completed', call_id: o.session || o.leg,
    phone: o.phone, at: o.ended ?? new Date().toISOString(), applied: false,
    payload: { source: 'twilio', carrier: 'telnyx', type: 'call.recording.completed', data: { object: { id: o.leg, recordingUrl: url, duration: secsBetween(o.started, o.ended) } } } };
}

/** Telnyx's voicemail check, stored where the screen already looks (call.amd:<ref>, answeredBy like Twilio's). */
export function amdRow(o: { ref: string; agent: string; phone: string; leg: string; result?: string }): Record<string, unknown> | null {
  if (!o.ref || !o.result || o.result === 'not_sure') return null;
  return { id: `call.amd:${o.ref}`, agent_id: o.agent || null, type: 'call.amd', call_id: o.leg, phone: o.phone, at: new Date().toISOString(), applied: true,
    payload: { source: 'twilio', carrier: 'telnyx', answeredBy: o.result === 'machine' ? 'machine_start' : 'human' } };
}

/** A missed call (shaped like the Twilio one in src/phone/inbox.ts). */
export function missedRow(leg: string, agent: string | null, from: string, why: string): Record<string, unknown> {
  return { id: `call.missed:${leg}`, agent_id: agent, type: 'call.missed', call_id: leg, phone: from, at: new Date().toISOString(), applied: true,
    payload: { source: 'twilio', carrier: 'telnyx', type: 'call.missed', data: { object: { id: leg, why } } } };
}

/** Telnyx's transcript as Quo-shaped dialogue (the agent's lines carry a userId), so notes and coaching read it like
 * the others. Telnyx gives one text; with speaker labels ("Speaker 0: …") the first voice on a call Dispatch placed is
 * the contact answering ("Hello?"), and on an incoming call it's the agent. No labels: one block, read as the call. */
export function dialogueFromText(text: string, o: { voicemail: boolean; incoming?: boolean }): { userId?: string; identifier: string; content: string }[] {
  const t = String(text ?? '').trim(); if (!t) return [];
  if (o.voicemail) return [{ identifier: 'contact', content: t.replace(/^\s*(speaker|channel)\s*\d+\s*:\s*/gim, '').trim() }];
  const re = /(?:^|\n|\s)(?:speaker|channel)\s*(\d+)\s*:\s*/gi;
  const marks = [...t.matchAll(re)];
  if (marks.length < 2) return [{ identifier: 'call', content: t }];
  const first = marks[0][1];
  const out: { userId?: string; identifier: string; content: string }[] = [];
  marks.forEach((m, i) => {
    const content = t.slice((m.index ?? 0) + m[0].length, i + 1 < marks.length ? marks[i + 1].index : t.length).trim();
    if (!content) return;
    const agent = o.incoming ? m[1] === first : m[1] !== first;
    out.push(agent ? { userId: 'agent', identifier: 'agent', content } : { identifier: 'contact', content });
  });
  return out;
}

/** What record_start asks for: both sides, mp3, and (when on) a transcript with the two voices told apart. */
export function recordBody(state: string, transcribe: boolean, voicemail = false): Record<string, unknown> {
  return { format: 'mp3', channels: voicemail ? 'single' : 'dual', client_state: state,
    ...(voicemail ? { play_beep: true, max_length: 120, timeout_secs: 8 } : {}),
    ...(transcribe ? { transcription: true, transcription_engine: 'deepgram/nova-3', transcription_language: 'en',
      ...(voicemail ? {} : { transcription_speaker_diarization: true, transcription_min_speaker_count: 2, transcription_max_speaker_count: 2 }) } : {}) };
}
