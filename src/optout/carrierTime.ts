// When a carrier first got one text, asked of the carrier itself. Only a time that can't move when the text is delivered
// again counts: Twilio's date_created (its date_sent is when it called Dispatch, so never that) and Telnyx's received_at.
import { twilioApi, within } from '../twilio/server';
import { telnyxApi } from '../telnyx/server';

export type Carrier = 'twilio' | 'telnyx';
/** The time as written by the carrier, or undefined when it can't say (busy, slow, unknown text). Never throws. */
export const carrierTime = (by: Carrier, id: string, ms = 2500): Promise<string | undefined> => within<string | undefined>(ms, by === 'twilio'
  ? twilioApi<{ date_created?: string }>(`/Messages/${encodeURIComponent(id)}.json`).then(m => m.date_created)
  : telnyxApi<{ data?: { received_at?: string } }>(`/messages/${encodeURIComponent(id)}`).then(m => m.data?.received_at), undefined);
