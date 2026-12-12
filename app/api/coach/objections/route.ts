// The Objections button (George, 2026-12-12, idea 4): what closed for our team on each objection. The expert library
// itself ships with the page (src/coach/objections.ts).
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { teamObjections } from '../../../../src/coach/teamRebuttals';

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    return NextResponse.json({ team: await teamObjections(db) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
