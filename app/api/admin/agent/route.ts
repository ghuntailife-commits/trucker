// Settings > Team > Add agent (George, 2026-11-30): puts a new agent on the sign-in list (people). Their team
// settings (goal, states, who they're under) are saved by the screen like any other Settings change.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling, teamSettings } from '../../../../src/live/server';
import type { AgentSetting } from '../../../../src/team/agents';

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    // a manager adds agents too (George, 2026-12-14: Victor)
    if (me.role !== 'admin' && me.role !== 'manager') return NextResponse.json({ error: 'Only an admin or manager can add agents.' }, { status: 403 });
    const b = await req.json().catch(() => ({})) as { id?: string; name?: string; email?: string; lead?: string | null; agent?: Partial<AgentSetting> };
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
    // A manager can't save the team settings from the screen, so the new agent goes into them here.
    const team = await teamSettings(db);
    if (team && !team.agents.some(a => a.id === id)) {
      const g = b.agent ?? {};
      const a: AgentSetting = { id, name, team: g.team === 'Greater' ? 'Greater' : 'Direct', role: 'agent', leadId: lead,
        states: Array.isArray(g.states) ? g.states.filter(x => typeof x === 'string').slice(0, 60) : [], goal: Number(g.goal) > 0 ? Math.round(Number(g.goal)) : 10000,
        quo: false, quoNumber: '', coaching: true, active: true };
      const { error: e2 } = await db.from('kv').update({ value: { ...team, agents: [...team.agents, a] }, updated_at: new Date().toISOString() })
        .eq('key', 'trucker-team-v1').eq('part', 'all');
      if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

/** Remove someone from Dispatch, or bring them back (George, 2026-12-20). Removing clears their sign-in email so they
 *  can't get in, and turns them off in the team settings; every contact, call, note and sale stays. Admin only. */
export async function PATCH(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can remove people.' }, { status: 403 });
    const b = await req.json().catch(() => ({})) as { id?: string; action?: string };
    const id = String(b.id ?? '');
    const team = await teamSettings(db);
    const a = team?.agents.find(x => x.id === id);
    if (!team || !a) return NextResponse.json({ error: 'No one with that id.' }, { status: 404 });
    if (a.role === 'admin') return NextResponse.json({ error: 'The admin can\'t be removed.' }, { status: 400 });
    const { data: row } = await db.from('people').select('email').eq('agent_id', id).maybeSingle();
    const now = new Date().toISOString();
    let next: AgentSetting;
    if (b.action === 'remove') {
      const email = (row as { email: string | null } | null)?.email ?? a.removedEmail ?? '';
      const { error } = await db.from('people').update({ email: null, updated_at: now }).eq('agent_id', id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      next = { ...a, active: false, removedAt: Date.now(), ...(email ? { removedEmail: email } : {}) };
    } else if (b.action === 'restore') {
      const email = a.removedEmail ?? '';
      if (email) {
        const { data: taken } = await db.from('people').select('agent_id').ilike('email', email);
        if ((taken ?? []).some((r: { agent_id: string }) => r.agent_id !== id)) return NextResponse.json({ error: `${email} now signs in as someone else.` }, { status: 409 });
        const { error } = await db.from('people').update({ email, updated_at: now }).eq('agent_id', id);
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      }
      const { removedAt: _r, removedEmail: _e, ...rest } = a; void _r; void _e;
      next = { ...rest, active: true };
    } else return NextResponse.json({ error: 'Remove or restore?' }, { status: 400 });
    const { error: e2 } = await db.from('kv').update({ value: { ...team, agents: team.agents.map(x => (x.id === id ? next : x)) }, updated_at: now })
      .eq('key', 'trucker-team-v1').eq('part', 'all');
    if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
    return NextResponse.json({ ok: true, agent: next });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
