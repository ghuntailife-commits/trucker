// Twilio reports how a call to a contact went (George, 2026-11-27). Stored like Quo's events, so the contact gets
// "Dispatch call: 2m 03s" and the dial counts.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { readTwilio } from '../../../../src/twilio/server';
import { statusRow } from '../../../../src/twilio/twilio';

export async function POST(req: Request) {
  const tw = await readTwilio(req);
  if (!tw) return new Response('not from Twilio', { status: 403 });
  // ring my cell: the call to the agent's own phone. When they answered, the contact's own report covers it.
  if (tw.q.get('cell') && tw.p.CallStatus === 'completed') return NextResponse.json({ ok: true });
  const row = statusRow(tw.p, tw.q.get('a') ?? '', tw.q.get('p') ?? tw.p.To ?? '');
  if (row && tw.p.CallStatus === 'failed' && tw.q.get('p') && !tw.q.get('cell') && await notAnOutage()) {
    // the contact's own number could not be called (Twilio 13224 and the like): the screen marks it Bad number
    // (George, 2026-11-28). Several failing at once means a Twilio problem (like a $0 balance), so nothing is marked then.
    ((row.payload as { data: { object: Record<string, unknown> } }).data.object).badNumber = true;
  }
  if (row) {
    const { error } = await adminDb().from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (error) console.error('twilio status: could not store', error.message);
  }
  return NextResponse.json({ ok: true });
}

/** Fewer than 3 Dispatch calls failed across the team in the last 3 minutes. */
async function notAnOutage(): Promise<boolean> {
  const { data, error } = await adminDb().from('quo_events').select('payload').eq('type', 'call.completed')
    .gte('at', new Date(Date.now() - 3 * 60_000).toISOString()).limit(200);
  if (error) return false;
  const failed = (data ?? []).filter(r => (r.payload as { source?: string; data?: { object?: { status?: string } } } | null)?.source === 'twilio'
    && (r.payload as { data?: { object?: { status?: string } } }).data?.object?.status === 'failed').length;
  return failed < 3;
}
