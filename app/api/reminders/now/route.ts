// Right after an agent books an appointment: sends their "right after booking" confirmation now instead of waiting
// for the 10-minute reminder run (George, 2026-12-11). Only that kind of reminder goes out from here.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { publicUrl } from '../../../../src/twilio/server';
import { DEFAULT_REMINDERS } from '../../../../src/reminders/plan';
import { runAgent } from '../../../../src/reminders/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  const team = await teamSettings(db);
  const a = team?.agents.find(x => x.id === me.agentId);
  if (!team || !a || a.active === false || !a.autoRemind || !a.twilioText) return NextResponse.json({ ok: true, sent: 0, off: true });
  const r = await runAgent(db, a, { base: publicUrl(req).base, now: Date.now(), on: { ...DEFAULT_REMINDERS, ...(team.autoReminders ?? {}) }, only: x => x.when.kind === 'booked' });
  return NextResponse.json({ ok: true, ...r });
}
