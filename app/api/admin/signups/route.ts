// Settings > Agents: sign-up requests waiting for approval (src/signup/signup.ts). Admin or manager.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { approveSignup, declineSignup, listSignups } from '../../../../src/signup/server';

async function gate(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { error: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin' && me.role !== 'manager') return { error: NextResponse.json({ error: 'Only an admin or manager can approve agents.' }, { status: 403 }) };
  return { db, me };
}
export async function GET(req: Request) {
  const g = await gate(req); if ('error' in g) return g.error;
  const all = await listSignups(g.db);
  const { data: ls } = await g.db.from('people').select('agent_id,name').in('role', ['admin', 'lead']);
  return NextResponse.json({ leads: ls ?? [], signups: all.filter(s => s.status === 'pending' || (s.doneAt ?? 0) > Date.now() - 14 * 86_400_000) });
}
export async function POST(req: Request) {
  try {
    const g = await gate(req); if ('error' in g) return g.error;
    const b = await req.json().catch(() => ({})) as { uid?: string; action?: string; lead?: string };
    if (!b.uid) return NextResponse.json({ error: 'Which request?' }, { status: 400 });
    if (b.action === 'decline') { await declineSignup(g.db, b.uid, g.me.agentId); return NextResponse.json({ ok: true }); }
    const { data: ls } = await g.db.from('people').select('agent_id').in('role', ['admin', 'lead']);
    const lead = (ls ?? []).some((x: { agent_id: string }) => x.agent_id === b.lead) ? b.lead : undefined;
    const r = await approveSignup(g.db, b.uid, g.me.agentId, lead);
    return NextResponse.json(r, { status: 'error' in r ? 500 : 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
