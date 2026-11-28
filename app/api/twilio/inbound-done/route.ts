// The ringing of an incoming Dispatch call ended (George, 2026-11-28). Answered: nothing to do. Not answered (the
// agent was away, had Dispatch closed, or pressed Decline): log it for Missed calls and play the voicemail greeting.
import { after } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { readTwilio, xml } from '../../../../src/twilio/server';
import { voicemailTwiml, twilioE164 } from '../../../../src/twilio/twilio';
import { missedRow } from '../../../../src/phone/inbox';

export const maxDuration = 30;

export async function POST(req: Request) {
  const tw = await readTwilio(req);
  if (!tw) return new Response('not from Twilio', { status: 403 });
  const agent = tw.q.get('a') || null;
  const from = twilioE164(tw.q.get('p') ?? '') || tw.q.get('p') || tw.p.From || '';
  const st = tw.p.DialCallStatus ?? '';
  if (st === 'completed' || st === 'answered') return xml('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  after(async () => {
    const { error } = await adminDb().from('quo_events').upsert(missedRow(tw.p.CallSid ?? '', agent, from, st || 'no-answer'), { onConflict: 'id', ignoreDuplicates: true });
    if (error) console.error('twilio missed call:', error.message);
  });
  return xml(`<?xml version="1.0" encoding="UTF-8"?><Response>${voicemailTwiml({ agent, base: tw.base, from })}</Response>`);
}
