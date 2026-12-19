// Calling inside Dispatch through Twilio (George, 2026-11-27). The agent talks through the browser (headset or
// earbuds); Twilio dials the contact from one of the team's numbers, local to the contact when there is one,
// records the call, and tells Dispatch when it ends. Those events go into quo_events like Quo's, so notes, dial
// counts, recordings and coaching all work the same way. Server-side pieces only use node:crypto (no Twilio package).
// Pure, tested in test/twilio.test.ts.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AMD_WAIT_SECS } from './amd';
export { AMD_WAIT_SECS, hangsUpOn } from './amd';

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export interface TwilioEnv { accountSid: string; apiKey: string; apiSecret: string; appSid: string; authToken: string }
export function twilioEnv(env: Record<string, string | undefined> = process.env): TwilioEnv | null {
  const v = { accountSid: env.TWILIO_ACCOUNT_SID, apiKey: env.TWILIO_API_KEY, apiSecret: env.TWILIO_API_SECRET, appSid: env.TWILIO_TWIML_APP_SID, authToken: env.TWILIO_AUTH_TOKEN };
  if (!v.accountSid || !v.apiKey || !v.apiSecret || !v.appSid || !v.authToken) return null;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).trim()])) as unknown as TwilioEnv;
}
/** The env names still missing, for the Settings page and error messages. */
export function twilioMissing(env: Record<string, string | undefined> = process.env): string[] {
  return ['TWILIO_ACCOUNT_SID', 'TWILIO_API_KEY', 'TWILIO_API_SECRET', 'TWILIO_TWIML_APP_SID', 'TWILIO_AUTH_TOKEN'].filter(k => !env[k]?.trim());
}

/** The browser's pass to make and take calls as this agent (Twilio Access Token with a Voice grant), for an hour. */
export function accessToken(e: Pick<TwilioEnv, 'accountSid' | 'apiKey' | 'apiSecret' | 'appSid'>, identity: string, nowMs: number, ttl = 3600): string {
  const now = Math.floor(nowMs / 1000);
  const header = { cty: 'twilio-fpa;v=1', typ: 'JWT', alg: 'HS256' };
  const payload = { jti: `${e.apiKey}-${now}`, iss: e.apiKey, sub: e.accountSid, iat: now, nbf: now, exp: now + ttl,
    grants: { identity, voice: { incoming: { allow: true }, outgoing: { application_sid: e.appSid } } } };
  const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  return `${body}.${b64url(createHmac('sha256', e.apiSecret).update(body).digest())}`;
}

/** Checks a request really came from Twilio (X-Twilio-Signature: HMAC-SHA1 of the URL plus the sorted form fields). */
export function validTwilio(authToken: string, url: string, params: Record<string, string>, signature: string | null): boolean {
  if (!signature) return false;
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('');
  const want = createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64');
  const a = Buffer.from(want), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const e164 = (p: string) => { const d = p.replace(/\D/g, ''); return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === '1' ? `+${d}` : ''; };
export { e164 as twilioE164 };

/** A link to a recording that works without signing in but can't be guessed. */
export const recKey = (secret: string, sid: string) => createHmac('sha256', secret).update(`rec:${sid}`).digest('hex').slice(0, 24);

/** Auto-dial rings a contact this long before moving on (George, 2026-12-01: "make the dialer quicker on auto dial"). */
export const AUTO_RING_SECS = 20;

/** What Twilio does when the agent calls a contact: dial them from callerId, record both sides, report the result. */
export function outboundTwiml(o: { to: string; callerId: string; base: string; agent: string; contactPhone: string; record: boolean; notice: boolean; amdRef?: string }): string {
  const q = `a=${encodeURIComponent(o.agent)}&p=${encodeURIComponent(o.contactPhone)}`;
  const rec = o.record ? ` record="record-from-answer-dual" recordingStatusCallback="${esc(`${o.base}/api/twilio/recording?${q}`)}" recordingStatusCallbackEvent="completed"` : '';
  const whisper = o.record && o.notice ? ` url="${esc(`${o.base}/api/twilio/notice`)}"` : '';
  // auto-dial: Twilio listens in the background for a voicemail machine (the contact hears the agent right away).
  // It waits for the greeting to end, so a voicemail (greeting then a beep) can be told from a call screener, which
  // asks who is calling and waits with no beep (George, 2026-12-02: Austin's calls hung up on screeners)
  const amd = o.amdRef ? ` machineDetection="DetectMessageEnd" machineDetectionTimeout="${AMD_WAIT_SECS}" amdStatusCallbackMethod="POST" amdStatusCallback="${esc(`${o.base}/api/twilio/amd?${q}&r=${encodeURIComponent(o.amdRef)}`)}"` : '';
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${esc(o.callerId)}" answerOnBridge="true" timeout="${o.amdRef ? AUTO_RING_SECS : 30}" action="${esc(`${o.base}/api/twilio/dialed?${q}`)}"${rec}>` +
    `<Number statusCallback="${esc(`${o.base}/api/twilio/status?${q}`)}" statusCallbackEvent="initiated ringing answered completed"${whisper}${amd}>${esc(o.to)}</Number></Dial></Response>`;
}

/** Someone calls one of the team's numbers: ring the agent who talked with them last in Dispatch, else take a message. */
/** The voicemail greeting and recording, after a call nobody answered. */
export function voicemailTwiml(o: { agent: string | null; base: string; from: string; greeting?: string }): string {
  const q = `a=${encodeURIComponent(o.agent ?? '')}&p=${encodeURIComponent(o.from)}&vm=1`;
  return (o.greeting ?? `<Say voice="Polly.Joanna">Sorry we missed your call. Please leave your name and a good time to call you back.</Say>`) +
    `<Record maxLength="120" playBeep="true" recordingStatusCallback="${esc(`${o.base}/api/twilio/recording?${q}`)}" recordingStatusCallbackEvent="completed"/>`;
}

export function inboundTwiml(o: { agent: string | null; base: string; from: string; cell?: string; name?: string }): string {
  if (!o.agent) return `<?xml version="1.0" encoding="UTF-8"?><Response>${voicemailTwiml(o)}</Response>`;
  // when the ringing ends, /api/twilio/inbound-done logs a missed call and plays the voicemail (George, 2026-11-28: Missed calls)
  const done = `${o.base}/api/twilio/inbound-done?a=${encodeURIComponent(o.agent)}&p=${encodeURIComponent(o.from)}`;
  // ring my cell: the computer and the cell ring together; the cell shows the caller's own number and hears their name
  // the cell's own voicemail picking up (declined, or not answered in time) must not count as answered (George, 2026-12-16):
  // the whisper link hears it, drops the cell, and the call stays a missed call with Dispatch's voicemail
  const cell = o.cell ? `<Number machineDetection="Enable" machineDetectionTimeout="6" url="${esc(`${o.base}/api/twilio/whisper?n=${encodeURIComponent(o.name ?? '')}`)}">${esc(o.cell)}</Number>` : '';
  const cid = o.cell && e164(o.from) ? ` callerId="${esc(e164(o.from))}"` : '';
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial timeout="35" answerOnBridge="true" action="${esc(done)}"${cid}><Client>${esc(o.agent)}</Client>${cell}</Dial></Response>`;
}

/** The short line the contact hears when they pick up, before the agent is connected (recording notice). */
export const NOTICE_TWIML = `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Joanna">This call may be recorded.</Say></Response>`;

/** A Twilio call status report as a stored event, shaped like Quo's so quoNote reads it ("Dispatch call: 2m 03s"). */
export function statusRow(p: Record<string, string>, agent: string, phone: string): Record<string, unknown> | null {
  if (p.CallStatus !== 'completed' && p.CallStatus !== 'no-answer' && p.CallStatus !== 'busy' && p.CallStatus !== 'failed' && p.CallStatus !== 'canceled') return null;
  const secs = Number(p.CallDuration ?? 0) || 0;
  const answered = p.CallStatus === 'completed' && secs > 0;
  const sid = p.CallSid ?? '';
  return { id: `call.completed:${sid}`, agent_id: agent || null, type: 'call.completed', call_id: p.ParentCallSid || sid, phone,
    at: new Date().toISOString(), applied: false,
    payload: { source: 'twilio', type: 'call.completed', data: { object: { id: sid, direction: 'outgoing', duration: secs, status: answered ? 'answered' : p.CallStatus } } } };
}

/** A recording that finished, as a stored event with a link that plays it in the browser. */
export function recordingRow(p: Record<string, string>, agent: string, phone: string, base: string, secret: string, voicemail: boolean): Record<string, unknown> | null {
  const sid = p.RecordingSid; if (!sid || p.RecordingStatus && p.RecordingStatus !== 'completed') return null;
  const url = `${base}/api/twilio/rec/${sid}?k=${recKey(secret, sid)}`;
  return { id: `call.recording.completed:${sid}`, agent_id: agent || null, type: voicemail ? 'call.voicemail' : 'call.recording.completed', call_id: p.CallSid ?? null, phone,
    at: new Date().toISOString(), applied: false,
    payload: { source: 'twilio', type: 'call.recording.completed', data: { object: { id: sid, recordingUrl: url, duration: Number(p.RecordingDuration ?? 0) || 0 } } } };
}

/** Who picked up, from Twilio's voicemail check: a machine (or fax) is a voicemail; anything else is treated as a person. */
export const isMachine = (answeredBy: string | null | undefined) => /^(machine|fax)/.test(String(answeredBy ?? ''));

/** The voicemail check's answer as a stored event the screen looks up by the call's own reference. */
export function amdRow(p: Record<string, string>, agent: string, ref: string, phone: string): Record<string, unknown> | null {
  if (!ref || !p.AnsweredBy) return null;
  return { id: `call.amd:${ref}`, agent_id: agent || null, type: 'call.amd', call_id: p.CallSid ?? null, phone, at: new Date().toISOString(), applied: true,
    payload: { source: 'twilio', answeredBy: p.AnsweredBy, secs: Number(p.MachineDetectionDuration ?? 0) / 1000 || null } };
}
