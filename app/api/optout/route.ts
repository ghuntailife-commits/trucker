// Do Not Call across the team (George, 2026-12-22). The screen sends numbers and hears only which are blocked, never whose
// contact it is, who marked it or when.
//   call: may this one number be called right now ("ok", "blocked" or "unknown") · check: which of these can't be called ·
//   add: numbers this agent just marked Do Not Call · recheck: an Undo or a library Clear may have freed these
import { after, NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../src/live/server';
import { addOptOuts, blockedAmong, checkCall, prepareLater, recheckOptOuts } from '../../../src/optout/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const list = (x: unknown, max: number) => (Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string').slice(0, max) : []);

export async function POST(req: Request) {
  try {
    const db = adminDb(), me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const b = await req.json() as { call?: unknown; check?: unknown; add?: unknown; recheck?: unknown };
    if (typeof b.call === 'string') {
      const call = await checkCall(db, b.call);
      if (call === 'unknown') after(() => prepareLater(db));   // first use
      return NextResponse.json({ call });
    }
    const add = list(b.add, 5000), again = list(b.recheck, 20);
    if (add.length) await addOptOuts(db, add, me.agentId);
    if (again.length) await recheckOptOuts(db, again, { by: me.agentId, admin: me.role === 'admin' });
    return NextResponse.json({ blocked: await blockedAmong(db, list(b.check, 100_000)) });
  } catch (e) { console.error('optout', (e as Error).message); return NextResponse.json({ error: 'Could not check Do Not Call.' }, { status: 500 }); }
}
