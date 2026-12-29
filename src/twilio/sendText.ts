// Sending one text from Dispatch's numbers, shared by the screen (/api/twilio/sms) and the Claude connector
// (/api/mcp, George 2026-12-01). Twilio or Telnyx, whichever Settings says; from the number the contact last heard from.
import { adminDb, teamSettings } from '../live/server';
import { phoneForms, teamTwilioNumbers, twilioApi, within } from './server';
import { twilioE164, twilioEnv } from './twilio';
import { smsProblem, textFrom } from './sms';
import { MMS_KEY, pictureId, pictureUrl, readPicture } from './mms';
import { readSetup, telnyxApi } from '../telnyx/server';
import { telnyxSmsProblem } from '../telnyx/sms';
import { checkText, claimText, lastLook, refusedStatus, TEXT_REFUSED, textStatus, UNSURE, type Claim, type TextCheck } from '../optout/textGate';
import type { SaidById } from '../optout/consent';

/** `duplicate`: this exact text already went (or is going) out, so nothing was sent now. `held`: Do Not Call couldn't be
 *  checked, nothing was sent, and nothing will send by itself later. `unsure`: the carrier never clearly said yes or no. */
export type SendResult = { ok: true; from: string; id: string; duplicate?: true } | { error: string; status: number; held?: true; refused?: 'blocked' | 'stop'; unsure?: true };

type Svc = { sid: string; friendly_name: string; inbound_request_url?: string | null; use_inbound_webhook_on_number?: boolean };
let ready: { at: number; base: string; pool: string } | null = null;

/** Twilio only retries a failed connection unless told to. This asks it to deliver a text again when Dispatch couldn't save it. */
export const SMS_IN_RETRY = '#rc=5&rp=all';
/** Replies go to Dispatch, and every team number is in the texting service (checked at most every 10 minutes). */
async function setUp(base: string, pool: string[]) {
  const key = pool.join(',');
  if (ready && ready.base === base && ready.pool === key && Date.now() - ready.at < 600_000) return;
  const list = await twilioApi<{ services?: Svc[] }>('https://messaging.twilio.com/v1/Services?PageSize=50');
  const svc = (list.services ?? []).find(s => /dispatch/i.test(s.friendly_name));
  if (!svc) throw new Error('There is no "Dispatch" messaging service in Twilio.');
  const hook = `${base}/api/twilio/sms-in${SMS_IN_RETRY}`;
  if (svc.inbound_request_url !== hook || svc.use_inbound_webhook_on_number)
    await twilioApi(`https://messaging.twilio.com/v1/Services/${svc.sid}`, { form: { InboundRequestUrl: hook, InboundMethod: 'POST', UseInboundWebhookOnNumber: 'false' } });
  const inSvc = new Set<string>();
  let url: string | null = `https://messaging.twilio.com/v1/Services/${svc.sid}/PhoneNumbers?PageSize=500`;
  for (let i = 0; url && i < 5; i++) {
    const page: { phone_numbers?: { phone_number: string }[]; meta?: { next_page_url?: string | null } } = await twilioApi(url);
    for (const n of page.phone_numbers ?? []) inSvc.add(twilioE164(n.phone_number));
    url = page.meta?.next_page_url ?? null;
  }
  const missing = pool.map(n => twilioE164(n)).filter(n => n && !inSvc.has(n));
  if (missing.length) {
    const owned = await twilioApi<{ incoming_phone_numbers?: { sid: string; phone_number: string }[] }>('/IncomingPhoneNumbers.json?PageSize=1000');
    for (const n of owned.incoming_phone_numbers ?? []) if (missing.includes(n.phone_number))
      await twilioApi(`https://messaging.twilio.com/v1/Services/${svc.sid}/PhoneNumbers`, { form: { PhoneNumberSid: n.sid } }).catch(e => console.error('twilio sms: could not add', n.phone_number, (e as Error).message));
  }
  ready = { at: Date.now(), base, pool: key };
}

/** A team number asked for by the caller, if it is one of ours. */
const pick = (pool: string[], wanted?: string) => { const w = String(wanted ?? '').replace(/\D/g, '').slice(-10); if (!w) return undefined; const n = pool.find(x => x.replace(/\D/g, '').slice(-10) === w); return n ? twilioE164(n) || n : undefined; };

/** Every number Dispatch texts from right now. */
export async function textNumbers(): Promise<string[]> {
  const db = adminDb();
  const team = await within(6000, teamSettings(db), null);
  if (team?.textCarrier === 'telnyx') return ((await readSetup(db))?.numbers ?? []).map(n => twilioE164(n) || n);
  return teamTwilioNumbers(team).map(n => twilioE164(n) || n);
}

/** Sends a text as this agent. `media` = a picture from the screen (data URL), `fromWanted` = a team number to send from.
 *  Checked against Do Not Call and STOP right before it goes, and claimed once (src/optout/textGate.ts). `key` = one
 *  intended text (a reminder, a connector's idempotencyKey); without one, the same words to the same number within 10
 *  minutes count as the same text. */
export async function sendText(o: { agentId: string; base: string; to: string; content: string; media?: string; fromWanted?: string; /** who sent it, when not the screen ('claude') */ via?: string; key?: string }): Promise<SendResult> {
  let claim: Extract<Claim, { ok: true }> | null = null;
  const res = await sendTextInner(o, async (to, words) => {
    const db = adminDb();
    const heard: SaidById = new Map();
    const no = (c: Exclude<TextCheck, 'ok'>): SendResult => ({ error: TEXT_REFUSED[c], status: textStatus(c), ...(c === 'unknown' ? { held: true as const } : { refused: c }) });
    const check = await checkText(db, to, undefined, heard);
    if (check !== 'ok') return no(check);
    const c = await claimText(db, o.agentId, { key: o.key, to, words });
    if (c.ok) {
      claim = c;   // given back below when the last look refuses
      const last = await lastLook(db, to, heard);
      return last === 'ok' ? null : no(last);
    }
    if (!c.dup) return { error: c.error, status: 503, held: true };
    return c.state === 'sent' ? { ok: true, from: '', id: c.id ?? '', duplicate: true } : { error: UNSURE, status: 409, unsure: true };
  });
  const c = claim as Extract<Claim, { ok: true }> | null;
  // if this can't be saved the claim simply stays, which can only stop a repeat, never cause one
  if (c) await ('ok' in res ? c.done(res.id) : res.unsure ? c.unsure() : c.undo()).catch(e => console.error('text claim', (e as Error).message));
  return res;
}

/** Keeps the sent text. The text has gone by now, so a problem here is logged and never reported as not sent. */
async function noteSent(db: ReturnType<typeof adminDb>, row: Record<string, unknown>) {
  try { const { error } = await db.from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true }); if (error) throw new Error(error.message); }
  catch (e) { console.error('text sent but not kept:', (e as Error).message); }
}

/** Null = go ahead and send; anything else is the answer, and nothing is sent. */
type Gate = (to: string, words: string) => Promise<SendResult | null>;

async function sendTextInner(o: Parameters<typeof sendText>[0], gate: Gate): Promise<SendResult> {
  try {
    const db = adminDb();
    const me = { agentId: o.agentId };
    const { to: rawTo, content, media } = o;
    const team = await within(6000, teamSettings(db), null);
    const agent = team?.agents.find(a => a.id === me.agentId);
    if (!agent?.twilioText) return { error: 'Dispatch texting is not turned on for you in Settings.', status: 400 };
    const to = twilioE164(rawTo ?? '');
    const body = String(content ?? '').trim();
    if (!to) return { error: 'That number is not a full 10-digit number.', status: 400 };
    if (media && !agent.twilioMms) return { error: 'Picture texts are not turned on for you in Settings.', status: 400 };
    const pic = media ? readPicture(media) : null;
    if (pic && 'error' in pic) return { error: pic.error, status: 400 };
    if (!body && !pic) return { error: 'Write the text first.', status: 400 };
    if (body.length > 1600) return { error: 'That text is too long (1,600 characters at most).', status: 400 };
    // asked last, with nothing between it and the carrier: Do Not Call, STOP, once only, and Do Not Call and STOP again
    const mayGo = () => gate(to, [pic ? `pic:${pictureId(pic)}` : '', body].join('|'));
    const base = o.base;
    if (team?.textCarrier === 'telnyx') {
      // pictures through Telnyx too (George, 2026-12-01): kept the same way, Telnyx fetches the same signed link
      let link = '';
      if (pic) {
        const env = twilioEnv(); if (!env) return { error: 'Picture texts need Twilio set up on Vercel (it signs the picture link).', status: 500 };
        const id = pictureId(pic);
        const { error } = await db.from('kv').upsert({ key: MMS_KEY, part: id, owner: me.agentId, value: pic, updated_at: new Date().toISOString() });
        if (error) return { error: `Could not keep the picture: ${error.message}`, status: 500 };
        link = pictureUrl(base, env.apiSecret, id);
      }
      return await viaTelnyx(mayGo, db, base, me.agentId, to, body, link, o.fromWanted, o.via);
    }
    const pool = teamTwilioNumbers(team);
    if (!pool.length) return { error: 'Add your Dispatch numbers in Settings first.', status: 400 };
    await setUp(base, pool);
    // the number this contact last heard from (a Dispatch call or text)
    const { data: last } = await within<{ data: { payload: unknown }[] | null }>(4000, db.from('quo_events').select('payload').in('type', ['call.dialed', 'message.sent']).in('phone', phoneForms(to.replace(/\D/g, '').slice(-10)))
      .order('at', { ascending: false }).limit(1), { data: null });
    const from = pick(pool, o.fromWanted) ?? textFrom(pool, to, (last?.[0] as { payload?: { from?: string } } | undefined)?.payload?.from);
    if (!from) return { error: 'No Dispatch number to text from.', status: 400 };
    const env = twilioEnv(); if (!env) return { error: 'Twilio is not set up on Vercel yet.', status: 500 };
    // the picture is kept where Twilio can fetch it (the same picture is stored once)
    let mediaUrl = '';
    if (pic) {
      const id = pictureId(pic);
      const { error } = await db.from('kv').upsert({ key: MMS_KEY, part: id, owner: me.agentId, value: pic, updated_at: new Date().toISOString() });
      if (error) return { error: `Could not keep the picture: ${error.message}`, status: 500 };
      mediaUrl = pictureUrl(base, env.apiSecret, id);
    }
    const no = await mayGo(); if (no) return no;
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/Messages.json`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.apiKey}:${env.apiSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body, ...(mediaUrl ? { MediaUrl: mediaUrl } : {}), StatusCallback: `${base}/api/twilio/sms-in?status=1&a=${encodeURIComponent(me.agentId)}` }).toString() }).catch(e => { console.error('twilio text: no answer', (e as Error).message); return null; });
    if (!r) return { error: UNSURE, status: 502, unsure: true };
    const j = await r.json().catch(() => ({})) as { sid?: string; code?: number; message?: string };
    if (!j.sid) return refusedStatus(r.status) ? { error: smsProblem(j.code, j.message), status: 502 } : { error: UNSURE, status: 502, unsure: true };
    // remembered so replies come to this agent and the next text uses the same number (applied: the screen already noted it)
    await noteSent(db, { id: `message.sent:${j.sid}`, agent_id: me.agentId, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
      applied: true, payload: { source: 'twilio', from, ...(o.via ? { via: o.via } : {}), ...(mediaUrl ? { pic: mediaUrl } : {}), text: [pic ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } });
    return { ok: true, from, id: j.sid };
  } catch (e) { return { error: (e as Error).message, status: 500 }; }
}


/** The same text through Telnyx (George, 2026-11-30): from the number the contact last heard from, else the best local one. */
async function viaTelnyx(mayGo: () => Promise<SendResult | null>, db: ReturnType<typeof adminDb>, base: string, agent: string, to: string, body: string, picture: string, fromWanted?: string, via?: string): Promise<SendResult> {
  if (!body && !picture) return { error: 'Write the text first.', status: 400 };
  const setup = await readSetup(db);
  if (!setup?.msgProfileId) return { error: 'Telnyx texting isn\'t set up yet. Press Set up again in Settings.', status: 400 };
  if (!setup.numbers.length) return { error: 'There are no Telnyx numbers to text from.', status: 400 };
  const { data: last } = await within<{ data: { payload: unknown }[] | null }>(4000, db.from('quo_events').select('payload').in('type', ['call.dialed', 'message.sent']).in('phone', phoneForms(to.replace(/\D/g, '').slice(-10)))
    .order('at', { ascending: false }).limit(1), { data: null });
  const from = pick(setup.numbers, fromWanted) ?? textFrom(setup.numbers, to, (last?.[0] as { payload?: { from?: string } } | undefined)?.payload?.from);
  if (!from) return { error: 'No Telnyx number to text from.', status: 400 };
  const no = await mayGo(); if (no) return no;
  let id = '';
  try {
    const r = await telnyxApi<{ data: { id: string } }>('/messages', { body: { from, to, ...(body ? { text: body } : {}), ...(picture ? { media_urls: [picture], type: 'MMS' } : {}), messaging_profile_id: setup.msgProfileId,
      webhook_url: `${base}/api/telnyx/events?a=${encodeURIComponent(agent)}` } });
    id = r.data.id;
  } catch (e) {
    if (!refusedStatus((e as { status?: number }).status)) { console.error('telnyx text: no clear answer', (e as Error).message); return { error: UNSURE, status: 502, unsure: true }; }
    const m = (e as Error).message; const code = /\b(4\d{4})\b/.exec(m)?.[1];
    return { error: code ? telnyxSmsProblem(code, m) : `Telnyx said: ${m}`, status: 502 };
  }
  await noteSent(db, { id: `message.sent:${id}`, agent_id: agent, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
    applied: true, payload: { source: 'twilio', carrier: 'telnyx', from, ...(via ? { via } : {}), ...(picture ? { pic: picture } : {}), text: [picture ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } });
  return { ok: true, from, id };
}
