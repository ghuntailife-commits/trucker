// Settings > Team > Add agent (George, 2026-11-30): puts a new agent on the sign-in list (people). Their team
// settings (goal, states, who they're under) are saved by the screen like any other Settings change.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only an admin can add agents.' }, { status: 403 });
    const b = await req.json().catch(() => ({})) as { id?: string; name?: string; email?: string; lead?: string | null };
    const id = String(b.id ?? '').trim(), name = String(b.name ?? '').trim(), email = String(b.email ?? '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(id) || !name || name.length > 60) return NextResponse.json({ error: 'Give the agent a name.' }, { status: 400 });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'That email doesn\'t look right.' }, { status: 400 });
    const { data: have } = await db.from('people').select('agent_id,email');
    const rows = (have ?? []) as { agent_id: string; email: string | null }[];
    if (rows.some(r => r.agent_id === id)) return NextResponse.json({ error: `There is already an agent with the id "${id}".` }, { status: 409 });
    const taken = rows.find(r => r.email?.toLowerCase() === email);
    if (taken) return NextResponse.json({ error: `${email} already signs in as ${taken.agent_id}.` }, { status: 409 });
    const lead = b.lead && rows.some(r => r.agent_id === b.lead) ? b.lead : null;
    const { error } = await db.from('people').insert({ agent_id: id, name, email, role: 'agent', lead_id: lead, updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
