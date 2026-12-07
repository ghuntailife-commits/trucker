// Zoom connection (George, 2026-12-07). GET: connected? and the sign-in link. POST {disconnect}: forget it.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { authorizeUrl, forgetZoom, makeState, zoomReady, zoomStatus } from '../../../../src/zoom/zoom';

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (!zoomReady()) return NextResponse.json({ connected: false, setup: true });
    return NextResponse.json({ ...(await zoomStatus(db, me.agentId)), url: authorizeUrl(makeState(me.agentId)) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    await forgetZoom(db, me.agentId);
    return NextResponse.json({ ok: true, connected: false });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
