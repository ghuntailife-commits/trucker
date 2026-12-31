// Replies Dispatch missed (George, 2026-12-30), admin only: src/twilio/missedTexts.ts.
//  GET  ?since=2026-12-21     how many texts Twilio has from people that Dispatch never saved. Changes nothing.
//  POST {since}               adds them to Dispatch. Running it again adds nothing twice.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { recoverMissed } from '../../../../src/twilio/missedTexts';

export const maxDuration = 120;
const LONGEST = 60 * 86_400_000;

async function run(req: Request, since: unknown, save: boolean) {
  try {
    const db = adminDb(), me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can do this.' }, { status: 403 });
    const day = String(since ?? ''), at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
    if (!Number.isFinite(at) || at < Date.now() - LONGEST) return NextResponse.json({ error: 'Give a day in the last 60 days, like 2026-12-21.' }, { status: 400 });
    return NextResponse.json(await recoverMissed(db, day, save));
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
export const GET = (req: Request) => run(req, new URL(req.url).searchParams.get('since'), false);
export const POST = async (req: Request) => run(req, ((await req.json().catch(() => ({}))) as { since?: string }).since, true);
