// Texts coming in to Dispatch's numbers, and Twilio's report when a text we sent was not delivered (George,
// 2026-11-27). Set automatically as the "Dispatch" messaging service's incoming address by /api/twilio/sms.
import { adminDb, teamSettings } from '../../../../src/live/server';
import { lastAgentFor, readTwilio, twilioApi, within, xml } from '../../../../src/twilio/server';
import { failedRow, inboundRow } from '../../../../src/twilio/sms';
import { keepConsent, keepText, saidIn } from '../../../../src/optout/consent';
import { twilioE164 } from '../../../../src/twilio/twilio';

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

/** When Twilio got this text, or undefined when it can't say. */
const sentAt = (sid: string) => within(3000, twilioApi<{ date_sent?: string; date_created?: string }>(`/Messages/${sid}.json`).then(m => m.date_sent || m.date_created), undefined);

export async function POST(req: Request) {
  const tw = await readTwilio(req);
  if (!tw) return new Response('not from Twilio', { status: 403 });
  const db = adminDb();
  if (tw.q.get('status')) {
    const row = failedRow(tw.p, tw.q.get('a') || null);
    if (row) { const { error } = await db.from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true }); if (error) console.error('twilio sms status:', error.message); }
    return xml(EMPTY);
  }
  try {
    let row = inboundRow(tw.p, null);
    if (row) {
      // a START only counts from when it was sent, and Twilio's text log is what knows that
      if (saidIn(row)?.word === 'start') row = inboundRow(tw.p, null, await sentAt(tw.p.MessageSid || tw.p.SmsMessageSid));
      await keepConsent(db, row);
      const team = await within(5000, teamSettings(db), null);
      const from = twilioE164(tw.p.From ?? '') || tw.p.From || '';
      const agent = await within(5000, lastAgentFor(db, team, from), null) ?? team?.agents.find(a => a.role === 'admin' && a.twilio)?.id ?? null;
      await keepText(db, { ...row, agent_id: agent });
    }
  } catch (e) {
    // not saved, so not received: Twilio delivers it again (SMS_IN_RETRY in src/twilio/sendText.ts)
    console.error('twilio sms in:', (e as Error).message);
    return new Response('not saved, please retry', { status: 503 });
  }
  return xml(EMPTY);   // no automatic reply (Twilio answers STOP / HELP itself)
}
