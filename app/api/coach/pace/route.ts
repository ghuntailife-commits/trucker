// Talking speed per presentation (George, 2026-12-03), for My Coach and Numbers. Body: { agent: string | 'all', days }.
// Read from each presentation's saved Meet transcript once, then kept in kv dispatch-meet-pace-<agent> (part = the
// presentation id). When a game film was made for it, the pace in each part of the deck comes too.
// An agent sees only their own; the admin one agent or everyone.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { PRES_TYPE } from '../../../../src/meet/present';
import { MEET_TEXT_KEY } from '../../../../src/coach/search';
import { paceByStage, paceOf, spanSecs, type Pace } from '../../../../src/coach/pace';
import { stageSpans, type Film } from '../../../../src/coach/film';

export const maxDuration = 60;
const DAY = 86_400_000;
const PACE_KEY = (agent: string) => `dispatch-meet-pace-${agent}`;
type Saved = Pace & { stages?: { stage: string; wpm: number; minutes: number }[]; filmAt?: number };

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, days } = await req.json() as { agent: string; days?: number };
    const all = agent === 'all';
    if ((all || agent !== me.agentId) && me.role !== 'admin') return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    const since = new Date(Date.now() - Math.min(366, Math.max(7, days ?? 30)) * DAY).toISOString();
    let pq = db.from('quo_events').select('id,agent_id,at').eq('type', PRES_TYPE).gte('at', since).not('ai_tags', 'is', null).order('at', { ascending: false }).limit(1000);
    if (!all) pq = pq.eq('agent_id', agent);
    const { data: pres, error } = await pq;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { data: people } = await db.from('people').select('agent_id,name');
    const nameOf = (a: string) => (people ?? []).find(p => p.agent_id === a)?.name ?? a;

    const byAgent = new Map<string, { id: string; at: number }[]>();
    for (const p of pres ?? []) { const a = p.agent_id ?? ''; if (!a) continue; byAgent.set(a, [...(byAgent.get(a) ?? []), { id: p.id, at: Date.parse(p.at) }]); }
    const rows: { id: string; agentId: string; at: number; pace: Saved }[] = [];
    let missing = 0;
    for (const [a, list] of byAgent) {
      const ids = list.map(l => l.id);
      const got = new Map<string, Saved>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await db.from('kv').select('part,value').eq('key', PACE_KEY(a)).in('part', ids.slice(i, i + 200));
        for (const r of data ?? []) got.set(r.part, r.value as Saved);
      }
      const films = new Map<string, Film>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await db.from('kv').select('part,value').eq('key', `dispatch-meet-film-${a}`).in('part', ids.slice(i, i + 100));
        for (const r of data ?? []) films.set(r.part, r.value as Film);
      }
      const need = ids.filter(id => !got.has(id) || (films.has(id) && got.get(id)!.filmAt !== films.get(id)!.madeAt));
      for (let i = 0; i < need.length; i += 10) {
        const { data } = await db.from('kv').select('part,value').eq('key', MEET_TEXT_KEY(a)).in('part', need.slice(i, i + 10));
        const texts = new Map((data ?? []).map(r => [r.part as string, String((r.value as { t?: string })?.t ?? '')]));
        for (const id of need.slice(i, i + 10)) {
          const t = texts.get(id);
          if (!t) { missing++; continue; }
          const p = paceOf(t, nameOf(a));
          if (!p) continue;
          const f = films.get(id);
          const s: Saved = f ? { ...p, stages: paceByStage(p, spanSecs(stageSpans(f), f.seconds)), filmAt: f.madeAt } : p;
          got.set(id, s);
          await db.from('kv').upsert({ key: PACE_KEY(a), part: id, owner: a, value: s, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
        }
      }
      for (const l of list) { const s = got.get(l.id); if (s) rows.push({ id: l.id, agentId: a, at: l.at, pace: s }); }
    }
    rows.sort((x, y) => y.at - x.at);
    return NextResponse.json({ rows, missing });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
