// Ask ARC's sources (src/arc/kb.ts). GET: how many and when (anyone on the team). POST (admin only), in steps so no
// request is too big: { action: 'begin' } clears the old copy, { action: 'add', docs: [{ title, text, guide }], from }
// adds sources, { action: 'end', count } stamps the new copy.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY, type ArcDoc } from '../../../../src/arc/kb';
import { loadArc } from '../../../../src/arc/server';

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { docs, meta } = await loadArc(db);
    return NextResponse.json({ meta, titles: docs.map(d => d.title) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can change Spotter’s sources.' }, { status: 403 });
    const body = await req.json() as { action: 'begin' | 'add' | 'end'; docs?: ArcDoc[]; from?: number; count?: number };
    const stamp = new Date().toISOString();
    if (body.action === 'begin') {
      const { error } = await db.from('kv').delete().eq('key', ARC_KEY).like('part', 'd:____'); // the notebook's numbered parts only: resource-center files ('d:r…') stay
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'add') {
      const docs = (body.docs ?? []).filter(d => d && typeof d.title === 'string' && typeof d.text === 'string')
        .map(d => ({ title: d.title.slice(0, 300), text: d.text.slice(0, 400_000), guide: String(d.guide ?? '').slice(0, 5000) }));
      const from = Math.max(0, Math.floor(body.from ?? 0));
      const rows = docs.map((d, i) => ({ key: ARC_KEY, part: `d:${String(from + i).padStart(4, '0')}`, owner: 'shared', value: d, updated_at: stamp }));
      if (rows.length) { const { error } = await db.from('kv').upsert(rows, { onConflict: 'key,part' }); if (error) throw new Error(error.message); }
      return NextResponse.json({ ok: true, added: rows.length });
    }
    if (body.action === 'end') {
      const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: body.count ?? 0, updatedAt: Date.now(), by: me.agentId }, updated_at: stamp }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Unknown step.' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
