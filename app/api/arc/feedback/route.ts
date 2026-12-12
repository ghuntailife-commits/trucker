// Thumbs up / down on Spotter's answers (George, 2026-12-12). Any agent can rate; George sees the last 30 days
// in the Spotter report, with the thumbs-down answers so he can fix what it got wrong.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';

const FEEDBACK_KEY = 'dispatch-arc-feedback';
interface ArcRating { q: string; a: string; good: boolean; agent: string; at: number }

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ ratings: [] });
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const { data, error } = await db.from('kv').select('value').eq('key', FEEDBACK_KEY).gte('updated_at', since).limit(1000);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ratings: (data ?? []).map(r => r.value as ArcRating).sort((a, b) => b.at - a.at) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const b = await req.json() as { q?: string; a?: string; good?: boolean };
    const r: ArcRating = { q: String(b.q ?? '').slice(0, 1000), a: String(b.a ?? '').slice(0, 4000), good: !!b.good, agent: me.agentId, at: Date.now() };
    if (!r.q) return NextResponse.json({ error: 'Nothing to rate.' }, { status: 400 });
    // one rating per agent per question: a second tap changes it
    const part = `${me.agentId}:${r.q.toLowerCase().replace(/\W+/g, ' ').trim().slice(0, 120)}`;
    const { error } = await db.from('kv').upsert({ key: FEEDBACK_KEY, part, owner: 'shared', value: r, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
