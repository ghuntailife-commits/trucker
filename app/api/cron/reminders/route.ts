// Automatic appointment reminders (George, 2026-12-11). Runs every 10 minutes: for each agent with automatic
// reminders on, texts the reminders that are due from the agent's Dispatch texting numbers (src/reminders/plan.ts).
// What was sent is kept in kv dispatch-reminders (part = agent), so nothing goes out twice.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings } from '../../../../src/live/server';
import { join } from '../../../../src/live/parts';
import { publicUrl } from '../../../../src/twilio/server';
import { sendText } from '../../../../src/twilio/sendText';
import { DEFAULT_REMINDERS, dueReminders, pruneState, type RemState } from '../../../../src/reminders/plan';
import type { Contact } from '../../../../src/rules/types';
import type { MyTexts } from '../../../../src/quo/quo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const KEY = 'dispatch-reminders';
/** No agent sends more than this many reminders in one run, whatever happens. */
const RUN_CAP = 40;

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
    try {
      const [cRows, tRows, sRow] = await Promise.all([
        db.from('kv').select('value').eq('key', `dispatch-agent-${a.id}`).like('part', 'c:%'),
        db.from('kv').select('part,value').eq('key', `dispatch-texts-${a.id}`),
        db.from('kv').select('value').eq('key', KEY).eq('part', a.id).maybeSingle(),
      ]);
      if (cRows.error) throw new Error(cRows.error.message);
      const contacts = ((cRows.data ?? []) as { value: unknown }[]).flatMap(r => (Array.isArray(r.value) ? r.value : []) as Contact[]);
      const mine = tRows.data?.length ? join(Object.fromEntries((tRows.data as { part: string; value: unknown }[]).map(r => [r.part, r.value]))) as MyTexts : null;
      const firstRun = !sRow.data;
      const state: RemState = { sent: {}, seen: {}, ...((sRow.data?.value ?? {}) as Partial<RemState>) };
      const due = dueReminders({ contacts, now, on, state, agentName: a.name, mine, firstRun }).slice(0, RUN_CAP);
      const r = report[a.id] = { sent: 0, failed: [] as string[] };
      for (const x of due) {
        const res = await sendText({ agentId: a.id, base, to: x.to, content: x.body, via: 'reminder' });
        // a failure is marked too (with -1), so a bad number or an opted-out contact isn't retried every 10 minutes
        state.sent[x.key] = 'ok' in res ? now : -now;
        if ('ok' in res) r.sent++; else r.failed.push(`${x.c.id}: ${res.error}`);
      }
      const next = pruneState(state, now);
      const { error } = await db.from('kv').upsert({ key: KEY, part: a.id, owner: a.id, value: next, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    } catch (e) {
      console.error('reminders failed for', a.id, e);
      report[a.id] = { sent: 0, failed: [(e as Error).message] };
    }
  }
  return NextResponse.json({ ok: true, at: new Date(now).toISOString(), agents: agents.length, report });
}
