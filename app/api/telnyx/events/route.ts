// Telnyx tells Dispatch about every call here, and Dispatch answers with commands (George, 2026-11-28).
//   An agent's browser starts a call: it waits at Telnyx ("parked"); Dispatch picks the local number and transfers it
//   to the contact, recording from answer (and, for auto-dial, listening for a voicemail machine).
//   Someone calls a team number: Dispatch rings the agent who last talked with them, else plays voicemail.
//   Then hang-ups, recordings and the voicemail check are stored in quo_events, like Twilio's.
// Set as the webhook URL of both "Dispatch browser phones" and "Dispatch numbers" by Settings > Set up Telnyx.
import { NextResponse, after } from 'next/server';
import { adminDb, teamSettings } from '../../../../src/live/server';
import { publicUrl, within, lastAgentFor, lastFromFor, dialsToday, DAILY_CAP, readGreeting } from '../../../../src/twilio/server';
import { pickFrom } from '../../../../src/quo/localMatch';
import { notAnOutage } from '../../../../src/twilio/badNumber';
import { STANDARD_GREETING, GREETING_MAX_CHARS, greetingKey } from '../../../../src/twilio/greeting';
import { twilioEnv } from '../../../../src/twilio/twilio';
import { agentForSip, callAction, readSetup, readCred, validTelnyx } from '../../../../src/telnyx/server';
import { amdRow, badNumberCause, completedRow, e164, missedRow, packState, readState, recordingRow, sipFor, telnyxEnv, type CallState } from '../../../../src/telnyx/telnyx';

export const maxDuration = 30;

type Ev = { data?: { event_type?: string; occurred_at?: string; payload?: Record<string, unknown> } };
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function POST(req: Request) {
  const env = telnyxEnv();
  const body = await req.text();
  if (!env || !await validTelnyx(body, req.headers.get('telnyx-signature-ed25519'), req.headers.get('telnyx-timestamp'), env.publicKey)) {
    console.error('telnyx: bad or missing signature');
    await noteEvent({ type: 'refused: signature did not match (check TELNYX_PUBLIC_KEY)' });
    return new Response('not from Telnyx', { status: 403 });
  }
  const ev = JSON.parse(body) as Ev;
  const type = ev.data?.event_type ?? '';
  const p = ev.data?.payload ?? {};
  const at = ev.data?.occurred_at ?? new Date().toISOString();
  const id = str(p.call_control_id), leg = str(p.call_leg_id) || id, session = str(p.call_session_id);
  const st = readState(str(p.client_state));
  const { base } = publicUrl(req);
  try {
    if (type === 'call.initiated') await initiated(p, st, id);
    else if (type === 'call.answered') await answered(st, id, leg, at);
    else if (type === 'call.hangup') await hungUp(p, st, leg, session, at);
    else if (type === 'call.speak.ended' || type === 'call.playback.ended') {
      if (st?.k === 'vm') await callAction(id, 'record_start', { format: 'mp3', channels: 'single', play_beep: true, max_length: 120, timeout_secs: 8, client_state: packState(st) });
    } else if (type === 'call.machine.detection.ended' && st?.k === 'ob' && st.r) {
      const row = amdRow({ ref: st.r, agent: st.a ?? '', phone: st.p ?? '', leg, result: str(p.result) });
      if (row) await adminDb().from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    } else if (type === 'call.recording.saved' && st?.a !== undefined) {
      const row = recordingRow({ leg, session, agent: st.a ?? '', phone: st.p ?? '', base, secret: env.apiKey,
        started: str(p.recording_started_at), ended: str(p.recording_ended_at), voicemail: st.k === 'vm' });
      const secs = Number(((row.payload as { data: { object: { duration: number } } }).data.object.duration)) || 0;
      if (st.k !== 'vm' || secs >= 3) await adminDb().from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    }
    await noteEvent({ type, k: st?.k ?? (st?.a ? 'browser' : ''), state: str(p.state), dir: str(p.direction), from: str(p.from), to: str(p.to), cause: str(p.hangup_cause) || str(p.sip_hangup_cause) || str(p.result) });
  } catch (e) {
    console.error('telnyx', type, (e as Error).message);
    await noteEvent({ type, error: (e as Error).message, from: str(p.from), to: str(p.to) });
  }
  return NextResponse.json({ ok: true });
}

/** A new call: one an agent started in Dispatch (parked on the browser connection), or someone calling a team number. */
async function initiated(p: Record<string, unknown>, st: CallState | null, id: string) {
  if (st?.k) return;   // a leg Dispatch made itself (the transfer's other side): nothing to decide
  const db = adminDb();
  const [setup, team] = await Promise.all([within(4000, readSetup(db), null), within(4000, teamSettings(db), null)]);
  if (!setup) return;
  const conn = str(p.connection_id);
  if (conn === setup.browserId && p.state === 'parked') {
    // an agent's call: the browser says who (its own login is the proof it's one of ours) and auto-dial's reference
    // the browser says who; if its note didn't come through, its own login does
    const sipUser = str(p.from).replace(/^sips?:/i, '').split('@')[0];
    const who = st?.a || (sipUser ? await within(3000, agentForSip(db, sipUser), null) : null) || '';
    const agent = who && team?.agents.some(a => a.id === who && a.twilio) ? who : '';
    if (!agent) await callAction(id, 'hangup', {}).catch(() => null);
    if (!agent) throw new Error(`call from ${str(p.from) || 'unknown'} is not a Dispatch agent with calling on`);
    if (!e164(str(p.to))) await callAction(id, 'hangup', {}).catch(() => null);
    if (!e164(str(p.to))) throw new Error(`can't read the number dialed (${str(p.to)})`);
    const to = e164(str(p.to));
    if (!agent || !to) { await callAction(id, 'hangup', {}); return; }
    const [used, lastFrom] = await Promise.all([within(4000, dialsToday(db), {} as Record<string, number>), within(4000, lastFromFor(db, to), null)]);
    const { from } = pickFrom(setup.numbers, to, lastFrom, { used, cap: team?.twilioDailyCap ?? DAILY_CAP });
    if (!from) { await callAction(id, 'hangup', {}); throw new Error('no Telnyx numbers: press Set up Telnyx again'); }
    const ref = st?.r && /^[\w-]{6,64}$/.test(st.r) ? st.r : undefined;
    const mine: CallState = { k: 'oa', a: agent, p: to, ...(ref ? { r: ref } : {}) };
    await callAction(id, 'transfer', {
      to, from, timeout_secs: 30, client_state: packState(mine), target_leg_client_state: packState({ ...mine, k: 'ob', o: id }),
      ...(team?.twilioRecord !== false ? { record: 'record-from-answer', record_channels: 'dual', record_format: 'mp3' } : {}),
      ...(ref ? { answering_machine_detection: 'detect' } : {}),
    });
    // counted for the spam watch (applied: the screen's pull skips it)
    await within(3000, db.from('quo_events').upsert({ id: `call.dialed:${id}`, agent_id: agent, type: 'call.dialed', call_id: id, phone: to, at: new Date().toISOString(),
      applied: true, payload: { source: 'twilio', carrier: 'telnyx', from } }, { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
    return;
  }
  if (conn === setup.appId && p.direction === 'incoming') {
    // someone calling in: ring the agent who last talked with them, else the admin, else voicemail
    const from = e164(str(p.from)) || str(p.from);
    const agent = await within(4000, lastAgentFor(db, team, from), null) ?? team?.agents.find(a => a.role === 'admin' && a.twilio)?.id ?? null;
    const cred = agent ? await within(3000, readCred(db, agent), null) : null;
    if (agent) await within(2000, db.from('quo_events').upsert({ id: `call.ringing:${id}`, agent_id: agent, type: 'call.ringing', call_id: id, phone: from,
      at: new Date().toISOString(), applied: true, payload: { source: 'twilio', carrier: 'telnyx', type: 'call.ringing', data: { object: { id, direction: 'incoming' } } } },
      { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
    const theirs: CallState = { a: agent ?? '', p: from };
    if (agent && cred) {
      await callAction(id, 'transfer', { to: sipFor(cred.sip), from: e164(from) || undefined, timeout_secs: 25,
        client_state: packState({ ...theirs, k: 'ia' }), target_leg_client_state: packState({ ...theirs, k: 'ib', o: id }) });
    } else {
      if (!agent) await within(2000, db.from('quo_events').upsert(missedRow(id, null, from, 'no-agent'), { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
      await callAction(id, 'answer', { client_state: packState({ ...theirs, k: 'vm' }) });
    }
  }
}

/** A leg picked up. The contact's leg: noted, so its hang-up knows the talk time. Voicemail: the greeting plays. */
async function answered(st: CallState | null, id: string, leg: string, at: string) {
  if (!st?.k) return;
  const db = adminDb();
  if (st.k === 'ob' || st.k === 'ib') {
    await db.from('kv').upsert({ key: 'dispatch-telnyx-live', part: leg, owner: 'george', value: { answeredAt: at }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    return;
  }
  if (st.k === 'vm') {
    const g = st.a ? await within(2000, readGreeting(db, st.a), null) : null;
    const tw = twilioEnv();
    if (g?.kind === 'recorded' && g.wav && st.a && tw) {
      const v = g.v ?? 0;
      await callAction(id, 'playback_start', { audio_url: `https://www.dispatchdialer.com/api/twilio/greeting/${encodeURIComponent(st.a)}?v=${v}&k=${greetingKey(tw.apiSecret, st.a, v)}`, client_state: packState(st) });
    } else {
      const text = g?.kind === 'typed' && g.text?.trim() ? g.text.trim().slice(0, GREETING_MAX_CHARS) : STANDARD_GREETING;
      await callAction(id, 'speak', { payload: text, voice: 'female', language: 'en-US', client_state: packState(st) });
    }
  }
}

/** A leg hung up. The contact's leg: the call's result is stored. The agent's browser not answering an incoming call: missed, then voicemail. */
async function hungUp(p: Record<string, unknown>, st: CallState | null, leg: string, session: string, at: string) {
  if (!st?.k || (st.k !== 'ob' && st.k !== 'ib')) return;
  const db = adminDb();
  const { data } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx-live').eq('part', leg).maybeSingle();
  const answeredAt = (data?.value as { answeredAt?: string } | undefined)?.answeredAt ?? null;
  if (answeredAt) after(async () => { await db.from('kv').delete().eq('key', 'dispatch-telnyx-live').eq('part', leg); });
  const cause = str(p.hangup_cause), sipCause = str(p.sip_hangup_cause);
  if (st.k === 'ob') {
    const bad = !answeredAt && badNumberCause(sipCause) && await within(4000, notAnOutage(db), false);
    await db.from('quo_events').upsert(completedRow({ leg, session, agent: st.a ?? '', phone: st.p ?? '', cause, sipCause, answeredAt, endedAt: at, bad }), { onConflict: 'id', ignoreDuplicates: true });
    // nobody picked up: end the agent's side too, so the screen sees the call end
    if (!answeredAt && st.o) await callAction(st.o, 'hangup', {}).catch(() => null);
    return;
  }
  // ib: the agent's browser for an incoming call
  if (answeredAt) {
    await db.from('quo_events').upsert(completedRow({ leg, session, agent: st.a ?? '', phone: st.p ?? '', cause, answeredAt, endedAt: at, incoming: true }), { onConflict: 'id', ignoreDuplicates: true });
    return;
  }
  if (cause === 'originator_cancel') {   // the caller gave up while it rang
    await db.from('quo_events').upsert(missedRow(leg, st.a || null, st.p ?? '', 'hung-up'), { onConflict: 'id', ignoreDuplicates: true });
    return;
  }
  await db.from('quo_events').upsert(missedRow(leg, st.a || null, st.p ?? '', 'no-answer'), { onConflict: 'id', ignoreDuplicates: true });
  if (st.o) await callAction(st.o, 'answer', { client_state: packState({ k: 'vm', a: st.a, p: st.p }) }).catch(() => null);
}

/** The last 20 Telnyx events, shown in Settings > Telnyx so a failed test call says why (George, 2026-11-28). */
async function noteEvent(e: Record<string, string>) {
  try {
    const db = adminDb();
    const { data } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx').eq('part', 'log').maybeSingle();
    const list = Array.isArray(data?.value) ? data.value as unknown[] : [];
    const row = Object.fromEntries(Object.entries({ at: new Date().toISOString(), ...e }).filter(([, v]) => v));
    await db.from('kv').upsert({ key: 'dispatch-telnyx', part: 'log', owner: 'george', value: [row, ...list].slice(0, 20), updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  } catch { /* the log is only a help */ }
}
