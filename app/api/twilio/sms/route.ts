// Sends one text from Dispatch's own local numbers (George, 2026-11-27). Only for agents with Dispatch texting on.
// The first send also points the "Dispatch" messaging service's replies at /api/twilio/sms-in and adds any team
// number missing from it, so nothing needs setting up by hand in Twilio.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { phoneForms, publicUrl, teamTwilioNumbers, twilioApi, within } from '../../../../src/twilio/server';
import { twilioE164, twilioEnv } from '../../../../src/twilio/twilio';
import { smsProblem, textFrom } from '../../../../src/twilio/sms';
import { MMS_KEY, pictureId, pictureUrl, readPicture } from '../../../../src/twilio/mms';
import { readSetup, telnyxApi } from '../../../../src/telnyx/server';
import { telnyxSmsProblem } from '../../../../src/telnyx/sms';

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

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { to: rawTo, content, media } = await req.json() as { to: string; content: string; media?: string };
    const team = await within(6000, teamSettings(db), null);
    const agent = team?.agents.find(a => a.id === me.agentId);
    if (!agent?.twilioText) return NextResponse.json({ error: 'Dispatch texting is not turned on for you in Settings.' }, { status: 400 });
    const to = twilioE164(rawTo ?? '');
    const body = String(content ?? '').trim();
    if (!to) return NextResponse.json({ error: 'That number is not a full 10-digit number.' }, { status: 400 });
    if (media && !agent.twilioMms) return NextResponse.json({ error: 'Picture texts are not turned on for you in Settings.' }, { status: 400 });
    const pic = media ? readPicture(media) : null;
    if (pic && 'error' in pic) return NextResponse.json({ error: pic.error }, { status: 400 });
    if (!body && !pic) return NextResponse.json({ error: 'Write the text first.' }, { status: 400 });
    if (body.length > 1600) return NextResponse.json({ error: 'That text is too long (1,600 characters at most).' }, { status: 400 });
    const { base } = publicUrl(req);
    if (team?.textCarrier === 'telnyx') {
      // pictures through Telnyx too (George, 2026-12-01): kept the same way, Telnyx fetches the same signed link
      let link = '';
      if (pic) {
        const env = twilioEnv(); if (!env) return NextResponse.json({ error: 'Picture texts need Twilio set up on Vercel (it signs the picture link).' }, { status: 500 });
        const id = pictureId(pic);
        const { error } = await db.from('kv').upsert({ key: MMS_KEY, part: id, owner: me.agentId, value: pic, updated_at: new Date().toISOString() });
        if (error) return NextResponse.json({ error: `Could not keep the picture: ${error.message}` }, { status: 500 });
        link = pictureUrl(base, env.apiSecret, id);
      }
      return await viaTelnyx(db, base, me.agentId, to, body, link);
    }
    const pool = teamTwilioNumbers(team);
    if (!pool.length) return NextResponse.json({ error: 'Add your Dispatch numbers in Settings first.' }, { status: 400 });
    await setUp(base, pool);
    // the number this contact last heard from (a Dispatch call or text)
    const { data: last } = await within<{ data: { payload: unknown }[] | null }>(4000, db.from('quo_events').select('payload').in('type', ['call.dialed', 'message.sent']).in('phone', phoneForms(to.replace(/\D/g, '').slice(-10)))
      .order('at', { ascending: false }).limit(1), { data: null });
    const from = textFrom(pool, to, (last?.[0] as { payload?: { from?: string } } | undefined)?.payload?.from);
    if (!from) return NextResponse.json({ error: 'No Dispatch number to text from.' }, { status: 400 });
    const env = twilioEnv(); if (!env) return NextResponse.json({ error: 'Twilio is not set up on Vercel yet.' }, { status: 500 });
    // the picture is kept where Twilio can fetch it (the same picture is stored once)
    let mediaUrl = '';
    if (pic) {
      const id = pictureId(pic);
      const { error } = await db.from('kv').upsert({ key: MMS_KEY, part: id, owner: me.agentId, value: pic, updated_at: new Date().toISOString() });
      if (error) return NextResponse.json({ error: `Could not keep the picture: ${error.message}` }, { status: 500 });
      mediaUrl = pictureUrl(base, env.apiSecret, id);
    }
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.accountSid}/Messages.json`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.apiKey}:${env.apiSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body, ...(mediaUrl ? { MediaUrl: mediaUrl } : {}), StatusCallback: `${base}/api/twilio/sms-in?status=1&a=${encodeURIComponent(me.agentId)}` }).toString() });
    const j = await r.json().catch(() => ({})) as { sid?: string; code?: number; message?: string };
    if (!r.ok || !j.sid) return NextResponse.json({ error: smsProblem(j.code, j.message) }, { status: 502 });
    // remembered so replies come to this agent and the next text uses the same number (applied: the screen already noted it)
    await db.from('quo_events').upsert({ id: `message.sent:${j.sid}`, agent_id: me.agentId, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
      applied: true, payload: { source: 'twilio', from, ...(mediaUrl ? { pic: mediaUrl } : {}), text: [pic ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } }, { onConflict: 'id', ignoreDuplicates: true });
    return NextResponse.json({ ok: true, from });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

/** The same text through Telnyx (George, 2026-11-30): from the number the contact last heard from, else the best local one. */
async function viaTelnyx(db: ReturnType<typeof adminDb>, base: string, agent: string, to: string, body: string, picture: string) {
  if (!body && !picture) return NextResponse.json({ error: 'Write the text first.' }, { status: 400 });
  const setup = await readSetup(db);
  if (!setup?.msgProfileId) return NextResponse.json({ error: 'Telnyx texting isn\'t set up yet. Press Set up again in Settings.' }, { status: 400 });
  if (!setup.numbers.length) return NextResponse.json({ error: 'There are no Telnyx numbers to text from.' }, { status: 400 });
  const { data: last } = await within<{ data: { payload: unknown }[] | null }>(4000, db.from('quo_events').select('payload').in('type', ['call.dialed', 'message.sent']).in('phone', phoneForms(to.replace(/\D/g, '').slice(-10)))
    .order('at', { ascending: false }).limit(1), { data: null });
  const from = textFrom(setup.numbers, to, (last?.[0] as { payload?: { from?: string } } | undefined)?.payload?.from);
  if (!from) return NextResponse.json({ error: 'No Telnyx number to text from.' }, { status: 400 });
  let id = '';
  try {
    const r = await telnyxApi<{ data: { id: string } }>('/messages', { body: { from, to, ...(body ? { text: body } : {}), ...(picture ? { media_urls: [picture], type: 'MMS' } : {}), messaging_profile_id: setup.msgProfileId,
      webhook_url: `${base}/api/telnyx/events?a=${encodeURIComponent(agent)}` } });
    id = r.data.id;
  } catch (e) {
    const m = (e as Error).message; const code = /\b(4\d{4})\b/.exec(m)?.[1];
    return NextResponse.json({ error: code ? telnyxSmsProblem(code, m) : `Telnyx said: ${m}` }, { status: 502 });
  }
  await db.from('quo_events').upsert({ id: `message.sent:${id}`, agent_id: agent, type: 'message.sent', call_id: null, phone: to, at: new Date().toISOString(),
    applied: true, payload: { source: 'twilio', carrier: 'telnyx', from, ...(picture ? { pic: picture } : {}), text: [picture ? '[a picture]' : '', body].filter(Boolean).join(' ').slice(0, 1600) } }, { onConflict: 'id', ignoreDuplicates: true });
  return NextResponse.json({ ok: true, from });
}
