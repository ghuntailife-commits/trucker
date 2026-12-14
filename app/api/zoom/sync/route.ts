// Zoom presentations (George, 2026-12-07): reads the agent's Zoom cloud recordings that have an audio transcript and
// has Claude read each one like a Google Meet presentation (src/meet/readPres.ts). The contact: the agent's own pick
// (Wrong contact?), else the appointment closest in time (within 45 minutes), else the name said on the call.
// Meetings Claude reads as "not a presentation" (team calls, trainings) are remembered and not read again.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling, mayActFor } from '../../../../src/live/server';
import { apptNear, transcriptFile, zoomAccess, zoomDownload, zoomEventId, zoomReady, zoomRecordings } from '../../../../src/zoom/zoom';
import { readAndSave } from '../../../../src/meet/readPres';
import { transcriptText } from '../../../../src/meet/transcriptFile';
import { matchEvent, type Person } from '../../../../src/meet/present';

export const maxDuration = 300;
const PER_RUN = 2;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, people, appts, days } = await req.json() as { agent: string; people?: Person[]; appts?: (Person & { at: number })[]; days?: number };
    if (!(await mayActFor(db, me, agent))) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    if (!zoomReady()) return NextResponse.json({ connected: false, setup: true });
    let token: string | null;
    try { token = await zoomAccess(db, agent); } catch (e) { return NextResponse.json((e as Error).message === 'RECONNECT' ? { connected: false, reconnect: true } : { error: (e as Error).message }); }
    if (!token) return NextResponse.json({ connected: false });
    let meetings;
    try { meetings = await zoomRecordings(token, Math.min(365, Math.max(1, days ?? 14))); }
    catch (e) { return NextResponse.json((e as Error).message === 'RECONNECT' ? { connected: false, reconnect: true } : { error: (e as Error).message }); }

    const PINS = `dispatch-meet-pins-${agent}`;
    const { data: pinRows } = await db.from('kv').select('part,value').eq('key', PINS).in('part', ['all', 'auto']);
    const pins = (pinRows?.find(r => r.part === 'all')?.value as Record<string, Person | 'skip'> | undefined) ?? {};
    const auto = (pinRows?.find(r => r.part === 'auto')?.value as Record<string, string[]> | undefined) ?? {};
    const ids = meetings.map(m => `meet:${zoomEventId(m)}`);
    const { data: have } = ids.length ? await db.from('quo_events').select('id').in('id', ids) : { data: [] };
    const done = new Set((have ?? []).map(h => h.id as string));
    const todo = meetings.filter(m => { const e = zoomEventId(m); return pins[e] !== 'skip' && !auto[e] && !done.has(`meet:${e}`); });

    let saved = 0;
    const skipped: { title: string; why: string }[] = [];
    for (const m of todo.slice(0, PER_RUN)) {
      const eventId = zoomEventId(m), at = Date.parse(m.start_time ?? '') || Date.now();
      const title = m.topic || 'Zoom meeting';
      const pinned = pins[eventId] as Person | undefined;
      const near = apptNear(at, appts ?? []);
      const who = pinned ?? matchEvent({ id: eventId, summary: title, start: { dateTime: m.start_time } }, people ?? []) ?? (near ? { id: near.id, n: near.n, p: near.p } : null);
      let text = '';
      try { text = transcriptText('t.vtt', await zoomDownload(token, transcriptFile(m)!)); }
      catch (e) { skipped.push({ title, why: (e as Error).message }); continue; }
      const r = await readAndSave(db, agent, { eventId, at, title, text, source: 'Zoom', docTitle: `${title} (Zoom transcript)` }, who, people ?? [], !!pinned);
      if (r.saved) saved++;
      else if (r.notPresentation || /almost empty/.test(r.why)) {   // not read again
        auto[eventId] = ['zoom'];
        await db.from('kv').upsert({ key: PINS, part: 'auto', owner: agent, value: auto, updated_at: new Date().toISOString() });
      } else skipped.push({ title, why: r.why });
    }
    return NextResponse.json({ connected: true, saved, found: meetings.length, waiting: Math.max(0, todo.length - PER_RUN), more: todo.length > PER_RUN, skipped });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
