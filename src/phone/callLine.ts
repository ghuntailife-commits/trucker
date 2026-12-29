// Server only. What every outgoing call passes to lineFor, so the four places a call starts can't differ.
import type { TeamSettings } from '../team/agents';
import type { TelnyxSetup } from '../telnyx/server';
import { telnyxCanText } from '../telnyx/sms';
import { adminDb } from '../live/server';
import { DAILY_CAP, dialsToday, teamTwilioNumbers, within } from '../twilio/server';
import { twilioE164 } from '../twilio/twilio';
import type { LineAsk } from './line';

/** `team` null or `setup` undefined: it couldn't be read, so a first number isn't picked. */
export const callLine = (team: TeamSettings | null, setup: TelnyxSetup | null | undefined): Omit<LineAsk, 'prefer'> => ({
  use: 'call', twilio: team ? teamTwilioNumbers(team) : null, telnyx: setup === undefined ? null : setup?.numbers ?? [],
  canText: async n => (setup?.msgProfileId ? telnyxCanText(twilioE164(n) || n) : false),
  used: () => within(3000, dialsToday(adminDb()), {} as Record<string, number>), cap: team?.twilioDailyCap ?? DAILY_CAP,
});
