// A presentation transcript the agent uploads (George, 2026-12-07): for Zoom without cloud recording, or any recording
// Dispatch can't reach. The page turns the file into text (src/meet/transcriptFile.ts); Claude reads it here like a
// Google Meet transcript. A contact picked by the agent is kept (pinned), like "Wrong contact?".
import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { adminDb, whoIsCalling, mayActFor } from '../../../../src/live/server';
import { readAndSave } from '../../../../src/meet/readPres';
import type { Person } from '../../../../src/meet/present';

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, contact, at, title, text, people } = await req.json() as { agent: string; contact?: Person | null; at: number; title: string; text: string; people?: Person[] };
    if (!(await mayActFor(db, me, agent))) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    if (typeof text !== 'string' || !text.trim()) return NextResponse.json({ error: 'That file has no transcript text in it.' }, { status: 400 });
    if (text.length > 600_000) return NextResponse.json({ error: 'That transcript is too long to read (over 600,000 characters).' }, { status: 400 });
    const eventId = `upload-${createHash('sha1').update(`${agent}|${text.trim()}`).digest('hex').slice(0, 16)}`;
    if (contact) {
      const PINS = `dispatch-meet-pins-${agent}`;
      const { data: row } = await db.from('kv').select('value').eq('key', PINS).eq('part', 'all').maybeSingle();
      await db.from('kv').upsert({ key: PINS, part: 'all', owner: agent, value: { ...((row?.value as object) ?? {}), [eventId]: contact }, updated_at: new Date().toISOString() });
    }
    const r = await readAndSave(db, agent, { eventId, at: Number.isFinite(at) ? at : Date.now(), title: title || 'Uploaded transcript', text, source: 'Upload' }, contact ?? null, people ?? [], !!contact);
    if (!r.saved) return NextResponse.json({ error: r.why, notPresentation: r.notPresentation ?? false }, { status: 422 });
    return NextResponse.json({ ok: true, contactId: r.contactId });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
