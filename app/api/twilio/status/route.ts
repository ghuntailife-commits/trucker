// Twilio reports how a call to a contact went (George, 2026-11-27). Stored like Quo's events, so the contact gets
// "Dispatch call: 2m 03s" and the dial counts.
import { NextResponse, after } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { readTwilio, within } from '../../../../src/twilio/server';
import { statusRow } from '../../../../src/twilio/twilio';
import { notAnOutage } from '../../../../src/twilio/badNumber';

export const maxDuration = 30;

export async function POST(req: Request) {
  const tw = await readTwilio(req);
  if (!tw) return new Response('not from Twilio', { status: 403 });
  // ring my cell: the call to the agent's own phone. When they answered, the contact's own report covers it.
  if (tw.q.get('cell') && tw.p.CallStatus === 'completed') return NextResponse.json({ ok: true });
  // answer Twilio right away and store it just after (George, 2026-11-28: Twilio 15003 "total timeout" when the database was slow)
  after(async () => {
    const row = statusRow(tw.p, tw.q.get('a') ?? '', tw.q.get('p') ?? tw.p.To ?? '');
    if (row && tw.p.CallStatus === 'failed' && tw.q.get('p') && !tw.q.get('cell') && await within(5000, notAnOutage(adminDb()), false)) {
      // the contact's own number could not be called (Twilio 13224 and the like): the screen marks it Bad number
      // (George, 2026-11-28). Several failing at once means a Twilio problem (like a $0 balance), so nothing is marked then.
      ((row.payload as { data: { object: Record<string, unknown> } }).data.object).badNumber = true;
    }
    if (row) {
      const { error } = await adminDb().from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
      if (error) console.error('twilio status: could not store', error.message);
    }
  });
  return NextResponse.json({ ok: true });
}

