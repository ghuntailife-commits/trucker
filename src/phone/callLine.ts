// Server only. What every outgoing call passes to lineFor, so the places a call starts can't differ.
import type { TeamSettings } from '../team/agents';
import { readSetup, type TelnyxSetup } from '../telnyx/server';
import { adminDb } from '../live/server';
import { DAILY_CAP, dialsToday, teamTwilioNumbers, within } from '../twilio/server';
import type { LineAsk } from './line';

const ofTwilio = (team: TeamSettings | null) => (team ? teamTwilioNumbers(team) : null);
/** `team` null or `setup` undefined: it couldn't be read, so the call is held. */
export const callLine = (via: { twilio: TeamSettings | null } | { telnyx: TelnyxSetup | null | undefined; team: TeamSettings | null }): LineAsk => {
  const team = 'twilio' in via ? via.twilio : via.team;
  return { use: 'call', used: () => within(3000, dialsToday(adminDb()), {} as Record<string, number>), cap: team?.twilioDailyCap ?? DAILY_CAP,
    ...('twilio' in via ? { carrier: 'twilio', pool: ofTwilio(team), elsewhere: telnyxNumbers }
      : { carrier: 'telnyx', pool: via.telnyx === undefined ? null : via.telnyx?.numbers ?? [], elsewhere: async () => { const n = ofTwilio(team); if (!n) throw new Error('the Twilio numbers could not be read'); return n; } }) };
};
export const telnyxNumbers = async () => (await readSetup(adminDb()))?.numbers ?? [];
