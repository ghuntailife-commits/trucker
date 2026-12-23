import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { createPlan, changePlan, type Plan } from '../../../../src/coach/assignments';

export const dynamic = 'force-dynamic';
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (status: number) => reply({ error: 'Assignment unavailable' }, status);
export async function POST(req: Request) {
  const db = adminDb();
  const user = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in user || !user.agentId) return fail(401);
  const admin = user.role === 'admin';
  const b = await req.json().catch(() => null);
  if (!b || typeof b.agent !== 'string' || !b.agent || (!admin && b.agent !== user.agentId)) return fail(403);
  const table = () => db.from('coaching_assignments');
  if (b.action === 'queue' && admin) {
    const { data, error } = await table().select('plan').eq('closed', false);
    return error ? fail(503) : reply(data.map((r) => r.plan));
  }
  if (b.action === 'read') {
    const { data, error } = await table()
      .select('plan')
      .eq('agent', b.agent)
      .order('closed')
      .order('created_at', { ascending: false })
      .limit(11);
    return error ? fail(503) : reply(data.map((r) => r.plan));
  }
  const now = Date.now();
  if (b.action === 'create') {
    if (!admin) return fail(403);
    const team = await teamSettings(db);
    if (!team?.agents.some((a) => a.id === b.agent && a.active !== false)) return fail(400);
    let p: Plan;
    try {
      p = createPlan(b, now, crypto.randomUUID());
    } catch {
      return fail(400);
    }
    const { error } = await table().insert({ id: p.id, agent: p.agent, author: user.agentId, plan: p });
    return error ? fail(error.code === '23505' ? 409 : 503) : reply(p);
  }
  if (typeof b.id !== 'string' || !Number.isInteger(b.version)) return fail(400);
  const match = { id: b.id, agent: b.agent, version: b.version, closed: false };
  const { data, error } = await table().select('plan').match(match).maybeSingle();
  if (error || !data) return fail(error ? 503 : 409);
  let plan: Plan;
  try {
    plan = changePlan(data.plan, b.action, now, admin, user.agentId, b.due);
  } catch {
    return fail(403);
  }
  const saved = await table()
    .update({ plan, version: plan.version, closed: !!plan.closed })
    .match(match)
    .select('id')
    .maybeSingle();
  return saved.error ? fail(503) : saved.data ? reply(plan) : fail(409);
}
