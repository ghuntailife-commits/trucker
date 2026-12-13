// Spotter quiz mode (George, 2026-12-12, idea 5): POST { topic } returns 5 questions from the guides;
// POST { result: { topic, score, of, missed } } saves the agent's score. GET: admin sees the last 30 days of scores.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { QUIZ_KEY, type QuizScore } from '../../../../src/arc/extras';
import { makeQuiz } from '../../../../src/arc/extrasServer';

export const maxDuration = 120;

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    let q = db.from('kv').select('value').eq('key', QUIZ_KEY).gte('updated_at', since).limit(2000);
    if (me.role !== 'admin') q = q.like('part', `${me.agentId}:%`);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return NextResponse.json({ scores: (data ?? []).map(r => r.value as QuizScore).sort((a, b) => b.at - a.at) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const b = await req.json() as { topic?: string; result?: Partial<QuizScore> };
    if (b.result) {
      const r = b.result;
      const s: QuizScore = { agent: me.agentId, topic: String(r.topic ?? '').slice(0, 120), score: Math.max(0, Number(r.score) || 0), of: Math.max(1, Number(r.of) || 5), at: Date.now(),
        missed: (Array.isArray(r.missed) ? r.missed : []).map(x => String(x).slice(0, 300)).slice(0, 5) };
      const { error } = await db.from('kv').upsert({ key: QUIZ_KEY, part: `${me.agentId}:${s.at}`, owner: 'shared', value: s, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const topic = String(b.topic ?? '').trim().slice(0, 200);
    if (topic.length < 3) return NextResponse.json({ error: 'Pick a topic.' }, { status: 400 });
    const questions = await makeQuiz(db, me.agentId, topic);
    if (!questions.length) return NextResponse.json({ error: 'Spotter could not write a quiz on that. Try another topic.' }, { status: 502 });
    return NextResponse.json({ questions });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
