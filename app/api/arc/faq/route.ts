// FAQ from recorded presentations (George, 2026-12-12, idea 7). GET: when it was built; POST (admin): rebuild now.
// Also rebuilt every Monday by the Spotter folders cron.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { FAQ_PART } from '../../../../src/arc/extras';
import { buildFaq } from '../../../../src/arc/extrasServer';

export const maxDuration = 300;

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', FAQ_PART).maybeSingle();
    const v = data?.value as { text?: string; at?: number } | undefined;
    return NextResponse.json({ at: v?.at ?? null, questions: v?.text ? (v.text.match(/^###/gm) ?? []).length : 0, text: me.role === 'admin' ? v?.text ?? '' : undefined });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'George only.' }, { status: 403 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    return NextResponse.json(await buildFaq(db, me.agentId));
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
