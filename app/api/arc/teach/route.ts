// "Add to Spotter" (George, 2026-12-12, idea 2): George pastes a script, notes or a transcript (for example a top
// closer's rebuttals) and Spotter uses it from then on, credited to whoever it's from. Kept as part 'u:<id>' of the
// sources key, so a fresh import of the notebook never clears it. GET lists them; POST { title, from, text } adds;
// POST { remove: id } deletes. Admin only for changes.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';

export interface Taught { id: string; title: string; from: string; text: string; at: number; by: string }

async function bump(db: ReturnType<typeof adminDb>) {
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
}

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { data, error } = await db.from('kv').select('part,value').eq('key', ARC_KEY).like('part', 'u:%').limit(500);
    if (error) throw new Error(error.message);
    const items = (data ?? []).filter(r => !r.part.endsWith('-t')).map(r => r.value as Taught & { text: string }).sort((a, b) => b.at - a.at).map(t => ({ ...t, text: t.text.slice(0, 400) }));
    return NextResponse.json({ items });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only George can add to Spotter.' }, { status: 403 });
    const b = await req.json() as { title?: string; from?: string; text?: string; remove?: string };
    if (b.remove) {
      const { error } = await db.from('kv').delete().eq('key', ARC_KEY).in('part', [`u:${b.remove}`, `u:${b.remove}-t`]);
      if (error) throw new Error(error.message);
      await bump(db); return NextResponse.json({ ok: true });
    }
    const title = String(b.title ?? '').trim().slice(0, 200), from = String(b.from ?? '').trim().slice(0, 100), text = String(b.text ?? '').trim().slice(0, 200_000);
    if (!title || text.length < 20) return NextResponse.json({ error: 'Give it a title and paste the text.' }, { status: 400 });
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const item: Taught = { id, title: from ? `${title} (from ${from})` : title, from, text, at: Date.now(), by: me.agentId };
    const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: `u:${id}`, owner: 'shared', value: item, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    await bump(db);
    return NextResponse.json({ ok: true, id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
