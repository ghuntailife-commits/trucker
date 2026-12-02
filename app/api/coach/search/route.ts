// Search the full text of transcripts (George, 2026-12-02): call transcripts (Quo and Dispatch calls) and Google Meet
// presentations, for a medication, a doctor's name or anything else said. An agent searches only their own; the admin
// can search one agent or everyone. Body: { agent: string | 'all', q: string, days: number }.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { transcriptText } from '../../../../src/quo/events';
import { PRES_TYPE } from '../../../../src/meet/present';
import { findInText, MEET_TEXT_KEY, type TranscriptHit } from '../../../../src/coach/search';

export const maxDuration = 60;
const DAY = 86_400_000, MAX_HITS = 100;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, q, days } = await req.json() as { agent: string; q: string; days?: number };
    const all = agent === 'all';
    if ((all || agent !== me.agentId) && me.role !== 'admin') return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    if (!q || q.trim().length < 2) return NextResponse.json({ hits: [] });
    const since = new Date(Date.now() - Math.min(366, Math.max(1, days ?? 365)) * DAY).toISOString();
    const hits: TranscriptHit[] = [];

    // calls: the transcript sits in the event itself
    for (let from = 0; from < 20_000; from += 500) {
      let cq = db.from('quo_events').select('id,agent_id,at,phone,payload').eq('type', 'call.transcript.completed').gte('at', since).order('at', { ascending: false }).range(from, from + 499);
      if (!all) cq = cq.eq('agent_id', agent);
      const { data, error } = await cq;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        const s = findInText(transcriptText(r.payload, ''), q);
        if (s) hits.push({ kind: 'call', id: r.id, agentId: r.agent_id ?? '', at: Date.parse(r.at), phone: r.phone ?? '', title: '', snippets: s });
      }
      if ((data ?? []).length < 500) break;
    }

    // presentations: the full text is kept beside them (saved when Claude reads one; older ones are filled in by the Meet check)
    let pq = db.from('quo_events').select('id,agent_id,at,phone,payload').eq('type', PRES_TYPE).gte('at', since).limit(2000);
    if (!all) pq = pq.eq('agent_id', agent);
    const { data: pres } = await pq;
    const presById = new Map((pres ?? []).map(p => [p.id as string, p]));
    let missing = 0;
    for (let from = 0; from < 5000; from += 50) {
      let tq = db.from('kv').select('key,part,value').order('part').range(from, from + 49);
      tq = all ? tq.like('key', 'dispatch-meet-text-%') : tq.eq('key', MEET_TEXT_KEY(agent));
      const { data, error } = await tq;
      if (error) break;
      for (const r of data ?? []) {
        const p = presById.get(r.part);
        if (!p) continue;
        presById.delete(r.part);
        const s = findInText(String((r.value as { t?: string })?.t ?? ''), q);
        const pl = (p.payload ?? {}) as { title?: string; doc?: string };
        if (s) hits.push({ kind: 'pres', id: p.id, agentId: p.agent_id ?? '', at: Date.parse(p.at), phone: p.phone ?? '', title: pl.title ?? '', doc: pl.doc || undefined, snippets: s });
      }
      if ((data ?? []).length < 50) break;
    }
    missing = presById.size;   // presentations whose full text isn't saved yet
    hits.sort((a, b) => b.at - a.at);
    return NextResponse.json({ hits: hits.slice(0, MAX_HITS), more: hits.length > MAX_HITS, total: hits.length, missing });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
