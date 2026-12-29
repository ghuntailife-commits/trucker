// Telnyx tells Dispatch about every call here, and Dispatch answers with commands (George, 2026-11-28).
//   An agent's browser starts a call: it waits at Telnyx ("parked"); Dispatch picks the local number and transfers it
//   to the contact, recording from answer (and, for auto-dial, listening for a voicemail machine).
//   Someone calls a team number: Dispatch rings the agent who last talked with them, else plays voicemail.
//   Then hang-ups, recordings and the voicemail check are stored in quo_events, like Twilio's.
// Set as the webhook URL of both "Dispatch browser phones" and "Dispatch numbers" by Settings > Set up Telnyx.
import { checkCall, prepareLater } from '../../../../src/optout/server';
import { NextResponse, after } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { transcriptText } from '../../../../src/quo/events';
import { tagTranscript, worthNotes } from '../../../../src/quo/tagCall';
import { adminDb, teamSettings } from '../../../../src/live/server';
import { publicUrl, within, lastAgentFor, readGreeting } from '../../../../src/twilio/server';
import { callLine } from '../../../../src/phone/callLine';
import { lineFor } from '../../../../src/phone/line';
import { quoNumbers } from '../../../../src/team/agents';
import { notAnOutage } from '../../../../src/twilio/badNumber';
import { STANDARD_GREETING, GREETING_MAX_CHARS, greetingKey } from '../../../../src/twilio/greeting';
import { twilioEnv, AUTO_RING_SECS } from '../../../../src/twilio/twilio';
import { agentForSip, callAction, readSetup, readCred, validTelnyx } from '../../../../src/telnyx/server';
import { keepConsent, keepText } from '../../../../src/optout/consent';
import { telnyxFailedRow, telnyxInboundRow } from '../../../../src/telnyx/sms';
import { dialogueFromText, recordBody, amdRow, badNumberCause, completedRow, e164, missedRow, packState, readState, recordingRow, sipFor, telnyxEnv, type CallState } from '../../../../src/telnyx/telnyx';
import { aiClient } from '../../../../src/ai/spend';

export const maxDuration = 60;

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
    if (type === 'message.received' || type === 'message.finalized') { await textEvent(type, p, new URL(req.url).searchParams.get('a'), ev.data?.occurred_at); return NextResponse.json({ ok: true }); }
    if (type === 'call.initiated') await initiated(p, st, id);
    else if (type === 'call.answered') await answered(st, id, leg, at);
    else if (type === 'call.hangup') await hungUp(p, st, leg, session, at);
    else if (type === 'call.speak.ended' || type === 'call.playback.ended') {
      if (st?.k === 'vm') await recordStart(id, st, true);
    } else if ((type === 'call.machine.detection.ended' || type === 'call.machine.greeting.ended') && st?.k === 'ob' && st.r) {
      // auto-dial only skips a real voicemail: a machine that ends in a beep. Call screeners (Google, iPhone) don't beep,
      // so the agent stays on and talks through them (George, 2026-11-30)
      const res = str(p.result);
      const result = type === 'call.machine.greeting.ended' ? (res === 'beep_detected' ? 'machine' : '') : res === 'human' ? 'human' : '';
      const row = amdRow({ ref: st.r, agent: st.a ?? '', phone: st.p ?? '', leg, result });
      // a beep wins over an earlier 'human' guess, so a voicemail misread at first still gets skipped (George, 2026-12-01)
      if (row) await adminDb().from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: result !== 'machine' });
    } else if (type === 'call.machine.detection.ended' && st?.k === 'fc' && /machine|fax/.test(str(p.result))) {
      // the agent's cell went to its voicemail: a missed call, even though the caller can leave a message there
      await adminDb().from('quo_events').upsert(missedRow(leg, st.a || null, st.p ?? '', 'cell-voicemail'), { onConflict: 'id', ignoreDuplicates: true });
    } else if (type === 'call.recording.transcription.saved' && st?.a !== undefined) {
      const text = str(p.transcription_text);
      after(() => saveTranscript(text, st, str(p.recording_transcription_id) || leg, session || leg));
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
    // a text that wasn't saved was not received: Telnyx delivers it again
    if (type.startsWith('message.')) return new Response('not saved, please retry', { status: 503 });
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
    const [may, line] = await Promise.all([checkCall(db, to), lineFor(db, to, callLine({ telnyx: setup, team }))]);
    if (may !== 'ok') {   // on Do Not Call, or it could not be checked: nothing is dialed (George, 2026-12-22)
      if (may === 'unknown') after(() => prepareLater(db));
      await callAction(id, 'hangup', {}).catch(() => null);
      await noteEvent({ type: may === 'blocked' ? 'not dialed: Do Not Call' : 'not dialed: Do Not Call could not be checked', k: 'oa' });
      return;
    }
    if ('held' in line) {   // the contact's one number can't be used here: nothing is dialed
      await callAction(id, 'hangup', {}).catch(() => null);
      await noteEvent({ type: `not dialed: ${line.held}`, k: 'oa' });
      return;
    }
    const from = e164(line.from) || line.from;
    const ref = st?.r && /^[\w-]{6,64}$/.test(st.r) ? st.r : undefined;
    const mine: CallState = { k: 'oa', a: agent, p: to, ...(ref ? { r: ref } : {}) };
    await callAction(id, 'transfer', {
      to, from, timeout_secs: ref ? AUTO_RING_SECS : 30, early_media: false,   // auto-dial rings 20 s (George, 2026-12-01)
        // the agent's screen plays its own ring (George, 2026-11-30)
      client_state: packState(mine), target_leg_client_state: packState({ ...mine, k: 'ob', o: id }),
      ...(ref ? { answering_machine_detection: 'detect_beep' } : {}),
    });
    // shows in Settings' event list whether auto-dial's voicemail check was asked for on this call (2026-12-01 check)
    await noteEvent({ type: ref ? 'transfer (auto-dial: voicemail check on)' : 'transfer', k: 'oa', to, from });
    // counted for the spam watch (applied: the screen's pull skips it)
    await within(3000, db.from('quo_events').upsert({ id: `call.dialed:${id}`, agent_id: agent, type: 'call.dialed', call_id: id, phone: to, at: new Date().toISOString(),
      applied: true, payload: { source: 'twilio', carrier: 'telnyx', from } }, { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
    return;
  }
  if (conn === setup.appId && p.direction === 'incoming') {
    // someone calling in: ring the agent whose contact it is (the one who last talked with them, or whose list has them),
    // in Dispatch if they call from Dispatch, else on their Quo number, else their voicemail. Nobody's contact: the admin.
    // (George, 2026-12-01: other agents' contacts calling back rang him.)
    const from = e164(str(p.from)) || str(p.from);
    const found = await within(4000, lastAgentFor(db, team, from, true), 'slow');   // a slow lookup rings the admin as before
    const owner = found === 'slow' ? null : found;
    const admin = team?.agents.find(a => a.role === 'admin' && a.twilio)?.id ?? null;
    // nobody's contact (spam, robocalls, caller-ID callbacks): straight to the admin's voicemail, logged as missed,
    // instead of ringing or forwarding to him (George, 2026-12-16)
    if (!found && admin) {
      await within(2000, db.from('quo_events').upsert(missedRow(id, admin, from, 'unknown'), { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
      await callAction(id, 'answer', { client_state: packState({ a: admin, p: from, k: 'vm' }) });
      return;
    }
    const agent = owner ?? admin;
    const who = team?.agents.find(a => a.id === agent);
    const cred = agent && who?.twilio ? await within(3000, readCred(db, agent), null) : null;
    const fwd = who?.forwardTo ? e164(who.forwardTo) : '';   // the agent's cell, set in Settings (George, 2026-12-01)
    const quo = fwd || (!cred && who ? e164(quoNumbers(who.quoNumber)[0] ?? '') : '');
    if (agent && quo) {
      await within(2000, db.from('quo_events').upsert({ id: `call.forwarded:${id}`, agent_id: agent, type: 'call.forwarded', call_id: id, phone: from,
        at: new Date().toISOString(), applied: true, payload: { source: 'twilio', carrier: 'telnyx', type: 'call.forwarded', to: quo } },
        { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
      await noteEvent({ type: `forwarded to ${agent}'s ${fwd ? 'cell' : 'Quo'}`, k: 'fw', to: quo, from });
      // the agent's cell: its leg is watched, so a call nobody answers, or the cell's own voicemail takes, still shows in
      // Missed calls (George, 2026-12-16)
      await callAction(id, 'transfer', { to: quo, from: e164(from) || undefined, timeout_secs: 30, client_state: packState({ a: agent, p: from, k: 'fw' }),
        ...(fwd ? { target_leg_client_state: packState({ a: agent, p: from, k: 'fc', o: id }), answering_machine_detection: 'detect' } : {}) });
      return;
    }
    if (agent) await within(2000, db.from('quo_events').upsert({ id: `call.ringing:${id}`, agent_id: agent, type: 'call.ringing', call_id: id, phone: from,
      at: new Date().toISOString(), applied: true, payload: { source: 'twilio', carrier: 'telnyx', type: 'call.ringing', data: { object: { id, direction: 'incoming' } } } },
      { onConflict: 'id', ignoreDuplicates: true }).then(() => null), null);
    const theirs: CallState = { a: agent ?? '', p: from };
    if (agent && cred) {
      await callAction(id, 'transfer', { to: sipFor(cred.sip), from: e164(from) || undefined, timeout_secs: 35,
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
  if (st.k === 'fc') {   // the agent's cell picked up (them or their voicemail)
    await db.from('kv').upsert({ key: 'dispatch-telnyx-live', part: leg, owner: 'george', value: { answeredAt: at }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    return;
  }
  if (st.k === 'ob' || st.k === 'ib') {
    // record the contact's leg from answer (calls Dispatch placed), with a transcript for the notes and coaching
    if (st.k === 'ob') await recordStart(id, st, false).catch(e => noteEvent({ type: 'record_start', error: (e as Error).message }));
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
  if (!st?.k || (st.k !== 'ob' && st.k !== 'ib' && st.k !== 'fc')) return;
  const db = adminDb();
  const { data } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx-live').eq('part', leg).maybeSingle();
  const answeredAt = (data?.value as { answeredAt?: string } | undefined)?.answeredAt ?? null;
  if (answeredAt) after(async () => { await db.from('kv').delete().eq('key', 'dispatch-telnyx-live').eq('part', leg); });
  const cause = str(p.hangup_cause), sipCause = str(p.sip_hangup_cause);
  if (st.k === 'fc') {   // forwarded to the agent's cell and nobody picked up there: a missed call (George, 2026-12-16)
    if (!answeredAt) await db.from('quo_events').upsert(missedRow(leg, st.a || null, st.p ?? '', cause === 'originator_cancel' ? 'hung-up' : 'no-answer'), { onConflict: 'id', ignoreDuplicates: true });
    return;
  }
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

/** The last 300 Telnyx events, shown in Settings > Telnyx so a failed call says why (George, 2026-11-28; 300 from 2026-11-30).
 * Problems (errors, refusals) are also kept in their own list of 100, so a busy day can't push them out of sight. */
async function noteEvent(e: Record<string, string>) {
  try {
    const db = adminDb();
    const row = Object.fromEntries(Object.entries({ at: new Date().toISOString(), ...e }).filter(([, v]) => v));
    const add = async (part: string, keep: number) => {
      const { data } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx').eq('part', part).maybeSingle();
      const list = Array.isArray(data?.value) ? data.value as unknown[] : [];
      await db.from('kv').upsert({ key: 'dispatch-telnyx', part, owner: 'george', value: [row, ...list].slice(0, keep), updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    };
    await add('log', 300);
    if (e.error || e.type?.startsWith('refused')) await add('errors', 100);
  } catch { /* the log is only a help */ }
}

/** Starts recording a leg, with a transcript when Settings says so. If Telnyx refuses the transcript part, it records anyway. */
async function recordStart(id: string, st: CallState, voicemail: boolean) {
  const team = await within(3000, teamSettings(adminDb()), null);
  if (!voicemail && team?.twilioRecord === false) return;
  const transcribe = team?.twilioTranscribe !== false;
  try { await callAction(id, 'record_start', recordBody(packState(st), transcribe, voicemail)); }
  catch (e) {
    if (!transcribe) throw e;
    await noteEvent({ type: 'record_start', error: `transcript refused, recording without it: ${(e as Error).message}` });
    await callAction(id, 'record_start', recordBody(packState(st), false, voicemail));
  }
}

/** Telnyx's transcript is ready: Claude writes the call notes and coaching tags, stored like a Twilio transcript. */
async function saveTranscript(text: string, st: CallState, tid: string, callId: string) {
  try {
    const dialogue = dialogueFromText(text, { voicemail: st.k === 'vm', incoming: st.k === 'ib' });
    const payload = { source: 'twilio', carrier: 'telnyx', type: 'call.transcript.completed', data: { object: { id: tid, dialogue } } };
    const plain = transcriptText(payload);
    let ai: string | null = null, tags: unknown = null;
    if (plain.length <= 40 || !worthNotes(dialogue, st.k === 'vm')) ai = '';   // the contact barely spoke: no Claude notes
    else if (process.env.ANTHROPIC_API_KEY) {
      try { const got = await tagTranscript(aiClient('Call notes', st.a), plain); ai = got?.note || null; tags = got?.tags ?? null; }
      catch (e) { console.error('telnyx transcript: notes failed', (e as Error).message); }
    }
    const row: Record<string, unknown> = { id: `call.transcript.completed:${tid}`, agent_id: st.a || null, type: 'call.transcript.completed', call_id: callId,
      phone: st.p ?? '', at: new Date().toISOString(), applied: false, payload, ai_note: ai };
    const db = adminDb();
    let { error } = await db.from('quo_events').upsert(tags ? { ...row, ai_tags: tags } : row, { onConflict: 'id', ignoreDuplicates: true });
    if (error && tags && /ai_tags/.test(error.message)) ({ error } = await db.from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true }));
    if (error) throw new Error(error.message);
  } catch (e) { await noteEvent({ type: 'transcript', error: (e as Error).message }); }
}

/** Texts (George, 2026-11-30): a reply goes to the agent who last called or texted that person; a text the carrier
 * refused is noted for the agent who sent it. */
async function textEvent(type: string, p: Record<string, unknown>, sender: string | null, sentAt?: string) {
  const db = adminDb();
  let row: Record<string, unknown> | null;
  if (type === 'message.received') {
    const from = (row = telnyxInboundRow(p, null, sentAt))?.phone as string | undefined;
    if (!row || !from) return;
    await keepConsent(db, row);
    const team = await within(5000, teamSettings(db), null);
    row.agent_id = await within(5000, lastAgentFor(db, team, from), null) ?? team?.agents.find(a => a.role === 'admin' && a.twilio)?.id ?? null;
  } else row = telnyxFailedRow(p, sender);
  if (!row) return;
  await keepText(db, row);
  await noteEvent({ type, from: String(row.phone ?? '') });
}
