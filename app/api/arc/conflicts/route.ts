// Conflicting sources (George, 2026-12-12, idea 6). Admin only. GET lists what was found; POST { from } checks the next
// batch of underwriting topics (the page calls again with the returned next until it's -1); POST { settle: id, answer }
// saves George's ruling as a Spotter source; POST { dismiss: id } drops one that isn't a real conflict.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { CONFLICTS_KEY, CONFLICT_TOPICS, settledDoc, type ArcConflict } from '../../../../src/arc/extras';
import { bumpArc, checkConflicts } from '../../../../src/arc/extrasServer';

export const maxDuration = 300;

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ conflicts: [] });
    const { data, error } = await db.from('kv').select('value').eq('key', CONFLICTS_KEY).limit(1000);
    if (error) throw new Error(error.message);
    return NextResponse.json({ conflicts: (data ?? []).map(r => r.value as ArcConflict).sort((a, b) => Number(!!a.settled) - Number(!!b.settled) || b.at - a.at), topics: CONFLICT_TOPICS.length });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'George only.' }, { status: 403 });
    const b = await req.json() as { from?: number; settle?: string; answer?: string; dismiss?: string };
    if (b.dismiss) {
      await db.from('kv').delete().eq('key', CONFLICTS_KEY).eq('part', b.dismiss);
      return NextResponse.json({ ok: true });
    }
    if (b.settle) {
      const answer = String(b.answer ?? '').trim().slice(0, 3000);
      if (!answer) return NextResponse.json({ error: 'Type the right answer first.' }, { status: 400 });
      const { data } = await db.from('kv').select('value').eq('key', CONFLICTS_KEY).eq('part', b.settle).maybeSingle();
      const c = data?.value as ArcConflict | undefined;
      if (!c) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
      const settled: ArcConflict = { ...c, settled: { answer, by: me.agentId, at: Date.now() } };
      await db.from('kv').upsert({ key: CONFLICTS_KEY, part: c.id, owner: 'shared', value: settled, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      await db.from('kv').upsert({ key: ARC_KEY, part: `g:ruling-${c.id}`, owner: 'shared', value: { ...settledDoc(c, answer), at: Date.now(), by: me.agentId }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      await bumpArc(db);
      return NextResponse.json({ ok: true });
    }
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const r = await checkConflicts(db, me.agentId, Math.max(0, Number(b.from) || 0));
    return NextResponse.json(r);
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
