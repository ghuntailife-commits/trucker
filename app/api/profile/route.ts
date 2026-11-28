// Display names and photos (George, 2026-11-28): each agent can pick the name and photo others see. Their official
// name stays in Settings and the reports. Kept in kv dispatch-profiles, one part per agent, readable by the team.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../src/live/server';
import { cleanProfile } from '../../../src/team/profile';

export async function GET(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  const { data, error } = await db.from('kv').select('part,value').eq('key', 'dispatch-profiles');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ profiles: Object.fromEntries((data ?? []).map(r => [r.part, r.value])) });
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const p = cleanProfile(await req.json());
    if ('error' in p) return NextResponse.json({ error: p.error }, { status: 400 });
    const { error } = await db.from('kv').upsert({ key: 'dispatch-profiles', part: me.agentId, owner: 'shared', value: p, updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
