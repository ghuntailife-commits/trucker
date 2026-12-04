// George's "Learn from our presentations now" on Coaching > Library (admin only). The same run happens once a week
// with the morning Playbook cron (app/api/coach/learn). See src/coach/knowledge.ts.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { learnKnowledge } from '../../../../src/coach/knowledgeServer';
import { aiClient } from '../../../../src/ai/spend';

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only George can run the learning by hand.' }, { status: 403 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const r = await learnKnowledge(db, aiClient('Team Playbook'));
    return NextResponse.json(r, { status: r.error ? 500 : 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
