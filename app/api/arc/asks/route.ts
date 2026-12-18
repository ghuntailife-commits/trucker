// Questions ARC couldn't answer from the guides (src/arc/asks.ts). GET: the admin sees all, an agent their own.
// POST (admin): { id, answer } answers one; the answer goes back to the agent and becomes one of ARC's sources.
// POST { id, dismiss: true } (admin) drops a question that needs no answer.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { loadRebuttals, storeRebuttals } from '../../../../src/coach/rebuttalsServer';
import { addRebuttals, matchDraft } from '../../../../src/coach/rebuttals';
import { ASKS_KEY, answerDoc, type ArcAsk } from '../../../../src/arc/asks';

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { data, error } = await db.from('kv').select('value').eq('key', ASKS_KEY).limit(1000);
    if (error) throw new Error(error.message);
    const all = (data ?? []).map(r => r.value as ArcAsk).filter(a => a?.id && (me.role === 'admin' || a.agent === me.agentId));
    return NextResponse.json({ asks: all.sort((a, b) => b.at - a.at).slice(0, 200) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only George answers these.' }, { status: 403 });
    const { id, answer, dismiss } = await req.json() as { id: string; answer?: string; dismiss?: boolean };
    const { data } = await db.from('kv').select('value').eq('key', ASKS_KEY).eq('part', id).maybeSingle();
    const ask = data?.value as ArcAsk | undefined;
    if (!ask) return NextResponse.json({ error: 'That question is gone.' }, { status: 404 });
    const stamp = new Date().toISOString();
    if (dismiss) { await db.from('kv').delete().eq('key', ASKS_KEY).eq('part', id); return NextResponse.json({ ok: true }); }
    const a = String(answer ?? '').trim().slice(0, 6000);
    if (!a) return NextResponse.json({ error: 'Type the answer first.' }, { status: 400 });
    const next: ArcAsk = { ...ask, answer: a, answeredAt: Date.now() };
    const { error } = await db.from('kv').upsert([
      { key: ASKS_KEY, part: id, owner: 'shared', value: next, updated_at: stamp },
      { key: ARC_KEY, part: `g:${id}`, owner: 'shared', value: answerDoc(next), updated_at: stamp },
      // a new stamp so every server reads ARC's sources again
      ...(await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle().then(r => r.data?.value ? [{ key: ARC_KEY, part: 'meta', owner: 'shared', value: { ...(r.data.value as object), updatedAt: Date.now() }, updated_at: stamp }] : [])),
    ], { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    // George's answer to a rebuttal question becomes a team rebuttal too (2026-12-17), filed under its objection
    if (/rebut|objection|what do i say|client said|they said|says? (they|he|she)/i.test(ask.q)) {
      const said = ask.q.match(/["“]([^"”]{3,200})["”]/)?.[1] ?? ask.q;
      const s0 = await loadRebuttals(db);
      const { store: s1, added } = addRebuttals(s0, [matchDraft(said, a)], '', me.agentId, Date.now());
      if (added) await storeRebuttals(db, s1, me.agentId);
    }
    return NextResponse.json({ ok: true, ask: next });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
