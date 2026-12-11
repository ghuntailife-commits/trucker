// Dialer use per agent for the Costs view (George, 2026-12-11), admin only.
//  GET ?period=today|month|last   per-day use per agent (the running record) and the period's total per agent
//  The screen splits the real Twilio + Telnyx bill by it (src/costs/byAgent.ts split).
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../../src/live/server';
import { periods } from '../../../../../src/costs/costs';
import { sumDays } from '../../../../../src/costs/byAgent';
import { daysBetween, readDays } from '../../../../../src/costs/useStore';
import { AGENT_KEY } from '../../../../../src/ai/spend';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';
const TZ = 'America/New_York';

export async function GET(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can see costs.' }, { status: 403 });
  try {
    const now = Date.now(), p = periods(now, TZ);
    const period = new URL(req.url).searchParams.get('period') ?? 'month';
    const lastDay = new Date(p.month - 12 * 3_600_000).toLocaleDateString('en-CA', { timeZone: TZ });
    const [from, to] = period === 'today' ? [p.todayKey, p.todayKey] : period === 'last' ? [`${p.lastKey}-01`, lastDay] : [`${p.monthKey}-01`, p.todayKey];
    const days = daysBetween(from, to);
    const [r, team, aiRows] = await Promise.all([readDays(db, days, p.todayKey), teamSettings(db),
      db.from('kv').select('part,value').eq('key', AGENT_KEY).in('part', days)]);
    // Claude spend per agent (tallied from 2026-12-11 on); '_team' = team-wide work like the Playbook
    const ai: Record<string, number> = {};
    for (const row of (aiRows.data ?? []) as { value: Record<string, { usd?: number }> }[]) for (const [a, t] of Object.entries(row.value ?? {})) ai[a] = (ai[a] ?? 0) + (t?.usd ?? 0);
    const agents = (team?.agents ?? []).map(a => ({ id: a.id, name: a.name, leadId: a.leadId ?? null }));
    return NextResponse.json({ at: now, period, from, to, days: r.days, missing: r.missing, total: sumDays(Object.values(r.days)), agents, ai, aiSince: '2026-12-11' },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
