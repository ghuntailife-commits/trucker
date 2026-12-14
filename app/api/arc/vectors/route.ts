// Meaning-based search (src/arc/vectors.ts). GET: how many sources Voyage has read. POST: read the new and changed
// ones for about 50 seconds (George presses Update until nothing is left; the daily cron keeps it current). Admin only.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { loadArc } from '../../../../src/arc/server';
import { bumpArc } from '../../../../src/arc/extrasServer';
import { syncVecs, vecCount, vectorsOn } from '../../../../src/arc/vectorServer';

export const maxDuration = 60;

export async function GET(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  const { docs } = await loadArc(db);
  return NextResponse.json({ on: vectorsOn(), have: await vecCount(db), total: docs.length });
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Admin only.' }, { status: 403 });
    const { docs } = await loadArc(db);
    const r = await syncVecs(db, docs, 45_000);
    if (r.done) await bumpArc(db);
    return NextResponse.json(r, { status: r.error ? 500 : 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
