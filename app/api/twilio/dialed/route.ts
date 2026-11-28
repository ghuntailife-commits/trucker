// Twilio's answer at the end of a Dispatch call (the Dial's action). When the contact's number could not be dialed at
// all (Twilio 13224 "invalid phone number", for example 214-585-8183 on 2026-11-28), the call never reaches the status
// report, so it is noted here and the screen marks the contact Bad number (George, 2026-11-28).
import { adminDb } from '../../../../src/live/server';
import { readTwilio } from '../../../../src/twilio/server';
import { notAnOutage } from '../../../../src/twilio/badNumber';

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response/>';
const xml = (s: string) => new Response(s, { headers: { 'Content-Type': 'text/xml' } });

export async function POST(req: Request) {
  const tw = await readTwilio(req);
  if (!tw) return new Response('not from Twilio', { status: 403 });
  const phone = tw.q.get('p') ?? '', agent = tw.q.get('a') ?? '';
  if (tw.p.DialCallStatus === 'failed' && phone) {
    try {
      const db = adminDb();
      const bad = await notAnOutage(db);
      const sid = tw.p.DialCallSid || tw.p.CallSid || '';
      await db.from('quo_events').upsert({ id: `call.completed:${sid}`, agent_id: agent || null, type: 'call.completed', call_id: tw.p.CallSid || sid, phone,
        at: new Date().toISOString(), applied: false,
        payload: { source: 'twilio', type: 'call.completed', data: { object: { id: sid, direction: 'outgoing', duration: 0, status: 'failed', ...(bad ? { badNumber: true } : {}) } } } },
        { onConflict: 'id', ignoreDuplicates: true });
    } catch (e) { console.error('twilio dialed:', (e as Error).message); }
  }
  return xml(EMPTY);
}
