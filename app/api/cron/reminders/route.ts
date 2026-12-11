// Automatic appointment reminders (George, 2026-12-11). Runs every 10 minutes: for each agent with automatic
// reminders on, texts the reminders that are due from the agent's Dispatch texting numbers (src/reminders/plan.ts).
// What was sent is kept in kv dispatch-reminders (part = agent), so nothing goes out twice.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings } from '../../../../src/live/server';
import { publicUrl } from '../../../../src/twilio/server';
import { DEFAULT_REMINDERS } from '../../../../src/reminders/plan';
import { runAgent } from '../../../../src/reminders/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, auth = req.headers.get('authorization');
  const fromCron = secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get('user-agent') ?? '');
  if (!fromCron) return NextResponse.json({ ok: true, reminders: 'automatic appointment reminder texts, every 10 minutes' });
  const db = adminDb(), now = Date.now(), base = publicUrl(req).base;
  const team = await teamSettings(db);
  if (!team) return NextResponse.json({ ok: true, agents: 0 });
  const on = { ...DEFAULT_REMINDERS, ...(team.autoReminders ?? {}) };
  const agents = team.agents.filter(a => a.active !== false && a.autoRemind && a.twilioText);
  const report: Record<string, { sent: number; failed: string[] }> = {};
  for (const a of agents) {
    try { report[a.id] = await runAgent(db, a, { base, now, on }); }
    catch (e) { console.error('reminders failed for', a.id, e); report[a.id] = { sent: 0, failed: [(e as Error).message] }; }
  }
  return NextResponse.json({ ok: true, at: new Date(now).toISOString(), agents: agents.length, report });
}
