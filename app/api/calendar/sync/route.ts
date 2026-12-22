// Keeps one agent's Google Calendar matching Dispatch (see src/calendar/google.ts). The browser sends every booked
// appointment and callback it has; the server adds, changes and removes calendar events, and returns appointments
// that were moved in Google Calendar so Dispatch can move them too. At most 40 writes per call; the browser calls again.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling, mayActFor } from '../../../../src/live/server';
import { calMsg, accessToken, adoptOriginals, deleteEvent, recoverRows, strayCopies, hashOf, listOthers, listOurs, planSync, putEvent, type Row, type WantedEvent } from '../../../../src/calendar/google';

export const maxDuration = 60;
const MAX = 20;

// what the admin's System status page shows for this agent's calendar
async function noteStatus(agent: string, v: { ok: boolean; error?: string; written?: number }) {
  try { await adminDb().from('kv').upsert({ key: 'dispatch-status-cal', part: agent, owner: 'george', value: { lastSync: Date.now(), ...v }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' }); }
  catch { /* status only */ }
}

export async function POST(req: Request) {
  let agentForStatus = '';
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, events } = await req.json() as { agent: string; events: WantedEvent[] };
    agentForStatus = agent;
    if (!(await mayActFor(db, me, agent))) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    const { data: tok } = await db.from('google_tokens').select('refresh_token').eq('agent_id', agent).maybeSingle();
    if (!tok) return NextResponse.json({ connected: false });
    let token: string;
    try { token = await accessToken(tok.refresh_token); }
    catch (e) { return NextResponse.json({ connected: false, reconnect: (e as Error).message === 'RECONNECT', error: (e as Error).message === 'RECONNECT' ? undefined : (e as Error).message }); }

    const now = Date.now();
    const { data: rowsRaw, error } = await db.from('calendar_events').select('uid,google_id,contact_id,start_at,hash').eq('agent_id', agent);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const rows0 = (rowsRaw ?? []).map(r => ({ ...r, start_at: Number(r.start_at) })) as Row[];
    const google = await listOurs(token, agent, now);
    // take over events the old sheet already made for the same contact and time, and drop Dispatch's own copies
    const before = await listOthers(token, now - 86_400_000, now + 180 * 86_400_000).catch(() => []);
    // rows lost to a failed database write come back from Google's own copy (no second event)
    const { rows, copies: adopted } = adoptOriginals(events, recoverRows(events, rows0, google), before);
    const stray = strayCopies(rows0, google, now);
    const plan = planSync(events, rows, google, now);

    let writes = 0;
    for (const m of plan.moved) {
      const { error: e1 } = await db.from('calendar_events').update({ start_at: m.start }).eq('agent_id', agent).eq('uid', m.row.uid);
      if (e1) return NextResponse.json({ error: calMsg(e1.message) }, { status: 500 });
    }
    const byUid = new Map(rows.map(r => [r.uid, r]));
    const done = new Set<string>();
    const links: Record<string, string> = {};   // Google Meet links for the agent's own events (George, 2026-12-01)
    for (const w of plan.upsert) {
      if (writes >= MAX) break;
      const r = byUid.get(w.uid);
      const { id, meet } = await putEvent(token, agent, w, r?.google_id);
      if (meet) links[w.uid] = meet;
      const { error: e2 } = await db.from('calendar_events').upsert({ agent_id: agent, uid: w.uid, google_id: id, contact_id: w.contactId, start_at: w.start, hash: hashOf(w) });
      // not saved: stop here and say so. Google's copy carries its uid, so the next sync finds it (recoverRows) and
      // updates it instead of adding another (calendar engine, Codex review 2026-12-21)
      if (e2) return NextResponse.json({ error: calMsg(e2.message), written: writes + 1 }, { status: 500 });
      done.add(w.uid); writes++;
    }
    // a copy goes only once its contact's row points at the original
    const copyOf = new Map(rows0.map(r => [r.google_id, r.uid]));
    const copies = [...new Set([...adopted.filter(id => done.has(copyOf.get(id) ?? '')), ...stray])];
    for (const id of copies) {
      if (writes >= MAX) break;
      if (google.has(id)) await deleteEvent(token, id, false).catch(() => undefined); // tried again next sync
      writes++;
    }
    for (const r of plan.remove) {
      if (writes >= MAX) break;
      await deleteEvent(token, r.google_id, false);
      await db.from('calendar_events').delete().eq('agent_id', agent).eq('uid', r.uid);
      writes++;
    }
    if (plan.forget.length) await db.from('calendar_events').delete().eq('agent_id', agent).in('uid', plan.forget.map(r => r.uid));
    const more = plan.upsert.length + adopted.length + stray.length + plan.remove.length > writes;
    // the agent's own Google events, shown on the Appointments calendar as busy time
    const others = more ? undefined : await listOthers(token, now - 8 * 86_400_000, now + 36 * 86_400_000).catch(() => undefined);
    await noteStatus(agent, { ok: true, written: writes });
    return NextResponse.json({ connected: true, moves: plan.moves, written: writes, more, others, links });
  } catch (e) {
    const msg = (e as Error).message;
    if (agentForStatus) await noteStatus(agentForStatus, { ok: false, error: msg === 'RECONNECT' ? 'Needs to reconnect Google' : msg.slice(0, 200) });
    return NextResponse.json(msg === 'RECONNECT' ? { connected: false, reconnect: true } : { error: msg }, { status: msg === 'RECONNECT' ? 200 : 500 });
  }
}
