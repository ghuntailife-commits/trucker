// What the agent hears on their cell before an incoming Dispatch call connects ("Dispatch call from Sam Sample").
// It only reads back the name already in its own link, so it answers even when Twilio's signature doesn't match the
// link exactly (George, 2026-12-05: answering forwarded calls on his cell said "application error").
import { readTwilio, xml } from '../../../../src/twilio/server';
import { cellMachine, whisperTwiml } from '../../../../src/twilio/cell';
export async function POST(req: Request) {
  const name = new URL(req.url).searchParams.get('n') ?? '';
  const tw = await readTwilio(req).catch(() => null);
  if (!tw) console.error('twilio whisper: unsigned or signature mismatch, answering anyway');
  // the cell's voicemail answered, not the agent: hang up the cell so Dispatch keeps ringing and logs a missed call
  // with its own voicemail (George, 2026-12-16: missed calls forwarded to the cell never showed up)
  if (cellMachine(tw?.p.AnsweredBy ?? new URL(req.url).searchParams.get('AnsweredBy'))) return xml('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  return xml(whisperTwiml(name));
}
export const GET = POST;
