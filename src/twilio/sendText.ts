// Sending one text from Dispatch's numbers, shared by the screen (/api/twilio/sms) and the Claude connector
// (/api/mcp, George 2026-12-01). Twilio or Telnyx, whichever Settings says; from the number the contact last heard from.
import { adminDb, teamSettings } from '../live/server';
import { knownNumbers, phoneForms, teamTwilioNumbers, twilioApi, within } from './server';
import { twilioE164, twilioEnv } from './twilio';
import { smsProblem, textFrom } from './sms';
import { MMS_KEY, pictureId, pictureUrl, readPicture } from './mms';
import { readSetup, telnyxApi } from '../telnyx/server';
import { telnyxCanText, telnyxSmsProblem } from '../telnyx/sms';
import { optedOut } from '../mcp/core';
import { textRoute, type Carrier } from '../phone/oneNumber';

export type SendResult = { ok: true; from: string; id: string } | { error: string; status: number };

type Svc = { sid: string; friendly_name: string; inbound_request_url?: string | null; use_inbound_webhook_on_number?: boolean };
let ready: { at: number; base: string; pool: string } | null = null;

/** Replies go to Dispatch, and every team number is in the texting service (checked at most every 10 minutes). */
async function setUp(base: string, pool: string[]) {
  const key = pool.join(',');
  if (ready && ready.base === base && ready.pool === key && Date.now() - ready.at < 600_000) return;
  const list = await twilioApi<{ services?: Svc[] }>('https://messaging.twilio.com/v1/Services?PageSize=50');
  const svc = (list.services ?? []).find(s => /dispatch/i.test(s.friendly_name));
  if (!svc) throw new Error('There is no "Dispatch" messaging service in Twilio.');
  const hook = `${base}/api/twilio/sms-in`;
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

/** The numbers this contact knows, asked twice before giving up. */
async function known(db: ReturnType<typeof adminDb>, to: string): Promise<string[] | null> {
  for (let i = 0; i < 2; i++) { const l = await within(4000, knownNumbers(db, to).catch(e => { console.error('text number lookup:', (e as Error).message); return null; }), null); if (l) return l; }
  return null;
}
/** Did they text STOP to any of our numbers? Each carrier only blocks its own STOPs, so a text that crosses to the other
 *  carrier checks here. Null = couldn't tell. */
async function stopped(db: ReturnType<typeof adminDb>, to: string): Promise<boolean | null> {
  return within<boolean | null>(4000, (async () => {
    const { data, error } = await db.from('quo_events').select('payload').eq('type', 'message.received').in('phone', phoneForms(to.replace(/\D/g, '').slice(-10))).order('at', { ascending: false }).limit(500);
    if (error) return null;
    return optedOut(((data ?? []) as { payload: { data?: { object?: { text?: string; body?: string } } } | null }[]).map(r => ({ direction: 'in' as const, text: String(r.payload?.data?.object?.text ?? r.payload?.data?.object?.body ?? '') })));
  })(), null);
}

/** Sends a text as this agent. `media` = a picture from the screen (data URL), `fromWanted` = a team number to send from. */
export async function sendText(o: { agentId: string; base: string; to: string; content: string; media?: string; fromWanted?: string; /** who sent it, when not the screen ('claude') */ via?: string }): Promise<SendResult> {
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
    const base = o.base;
    // the number this contact already knows, whichever carrier owns it (George, 2026-12-29: Ivan called from a Telnyx
    // number and texted from a Twilio one, and people cancelled)
    const main: Carrier = team?.textCarrier === 'telnyx' ? 'telnyx' : 'twilio';
    const pool = teamTwilioNumbers(team);
    const setup = await within(4000, readSetup(db), null);
    let route: { carrier: Carrier; from: string } | null = null;
    if (!o.fromWanted) {
      const lines = await known(db, to);
      // a reminder still goes out (it isn't tried again); anything typed waits rather than come from a new number
      if (!lines && o.via !== 'reminder') return { error: 'Not sent: Dispatch couldn\'t check which number this contact knows. Try again in a minute.', status: 503 };
      route = await textRoute(lines ?? [], { twilio: twilioEnv() ? pool : [], telnyx: setup?.msgProfileId ? setup.numbers : [] }, main,
        async (c, n) => c === 'twilio' || telnyxCanText(twilioE164(n) || n));
      if (route && route.carrier !== main) {
        const stop = await stopped(db, to);
        if (stop === null) return { error: 'Not sent: Dispatch couldn\'t check whether this person texted STOP. Try again in a minute.', status: 503 };
        if (stop) return { error: 'This person texted STOP, so texts to them are blocked. They can text START to allow them again.', status: 403 };
      }
    }
    if ((route?.carrier ?? main) === 'telnyx') {
      // pictures through Telnyx too (George, 2026-12-01): kept the same way, Telnyx fetches the same signed link
      let link = '';
      if (pic) {
        const env = twilioEnv(); if (!env) return { error: 'Picture texts need Twilio set up on Vercel (it signs the picture link).', status: 500 };
        const id = pictureId(pic);
        const { error } = await db.from('kv').upsert({ key: MMS_KEY, part: id, owner: me.agentId, value: pic, updated_at: new Date().toISOString() });
        if (error) return { error: `Could not keep the picture: ${error.message}`, status: 500 };
        link = pictureUrl(base, env.apiSecret, id);
      }
      return await viaTelnyx(db, base, me.agentId, to, body, link, o.fromWanted ?? route?.from, o.via);
    }
    if (!pool.length) return { error: 'Add your Dispatch numbers in Settings first.', status: 400 };
    await setUp(base, pool);
    const from = pick(pool, o.fromWanted ?? route?.from) ?? textFrom(pool, to, null);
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
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/Messages.json`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.apiKey}:${env.apiSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body, ...(mediaUrl ? { MediaUrl: mediaUrl } : {}), StatusCallback: `${base}/api/twilio/sms-in?status=1&a=${encodeURIComponent(me.agentId)}` }).toString() });
    const j = await r.json().catch(() => ({})) as { sid?: string; code?: number; message?: string };
    if (!r.ok || !j.sid) return { error: smsProblem(j.code, j.message), status: 502 };
    // remembered so replies come to this agent and the next text uses the same number (applied: the screen already noted it)
    await db.from('quo_events').upsert({ id: `message.sent:${j.sid}`, agent_id: me.agentId, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
      applied: true, payload: { source: 'twilio', from, ...(o.via ? { via: o.via } : {}), ...(mediaUrl ? { pic: mediaUrl } : {}), text: [pic ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } }, { onConflict: 'id', ignoreDuplicates: true });
    return { ok: true, from, id: j.sid };
  } catch (e) { return { error: (e as Error).message, status: 500 }; }
}


/** The same text through Telnyx (George, 2026-11-30): from the number the contact last heard from, else the best local one. */
async function viaTelnyx(db: ReturnType<typeof adminDb>, base: string, agent: string, to: string, body: string, picture: string, fromWanted?: string, via?: string): Promise<SendResult> {
  if (!body && !picture) return { error: 'Write the text first.', status: 400 };
  const setup = await readSetup(db);
  if (!setup?.msgProfileId) return { error: 'Telnyx texting isn\'t set up yet. Press Set up again in Settings.', status: 400 };
  if (!setup.numbers.length) return { error: 'There are no Telnyx numbers to text from.', status: 400 };
  const from = pick(setup.numbers, fromWanted) ?? textFrom(setup.numbers, to, null);
  if (!from) return { error: 'No Telnyx number to text from.', status: 400 };
  let id = '';
  try {
    const r = await telnyxApi<{ data: { id: string } }>('/messages', { body: { from, to, ...(body ? { text: body } : {}), ...(picture ? { media_urls: [picture], type: 'MMS' } : {}), messaging_profile_id: setup.msgProfileId,
      webhook_url: `${base}/api/telnyx/events?a=${encodeURIComponent(agent)}` } });
    id = r.data.id;
  } catch (e) {
    const m = (e as Error).message; const code = /\b(4\d{4})\b/.exec(m)?.[1];
    return { error: code ? telnyxSmsProblem(code, m) : `Telnyx said: ${m}`, status: 502 };
  }
  await db.from('quo_events').upsert({ id: `message.sent:${id}`, agent_id: agent, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
    applied: true, payload: { source: 'twilio', carrier: 'telnyx', from, ...(via ? { via } : {}), ...(picture ? { pic: picture } : {}), text: [picture ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } }, { onConflict: 'id', ignoreDuplicates: true });
  return { ok: true, from, id };
}
