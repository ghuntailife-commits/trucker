// The carriers' own record of a STOP, read right before a text goes (Codex item 4, 2026-12-29). It covers the one case
// Dispatch's records can't: nothing could be saved, so only the carrier knows. George chose this on 2026-12-29, knowing
// that a text is held while either carrier can't be reached. Its own module, so it can be taken out: this file, its test and
// the marked block in textGate.ts.
import { digits10 } from '../contacts/phones';
import { stopWord } from '../mcp/core';
import { telnyxApi } from '../telnyx/server';
import { telnyxEnv } from '../telnyx/telnyx';
import { twilioApi } from '../twilio/server';
import { twilioEnv } from '../twilio/twilio';
import { hear, type SaidById } from './consent';

const PAGES = { twilio: 3, telnyx: 20 };

/** Every STOP and START this person texted to a Twilio number, photos included. */
async function fromTwilio(n: string, all: SaidById) {
  let url: string | null | undefined = `/Messages.json?From=${encodeURIComponent(`+1${n}`)}&PageSize=1000`;
  for (let i = 0; url; i++) {
    if (i >= PAGES.twilio) throw new Error('too many texts to read');
    const page: { messages?: { sid?: string; direction?: string; body?: unknown; from?: string; date_created?: string }[]; next_page_uri?: string | null } = await twilioApi(url);
    if (!Array.isArray(page.messages)) throw new Error('no list of texts');
    for (const m of page.messages) {
      if (m.direction !== 'inbound' || digits10(m.from ?? '') !== n) continue;
      if (!m.sid || typeof m.body !== 'string') throw new Error('a text without its words');
      const word = stopWord(m.body), at = Date.parse(m.date_created ?? '');
      if (word) hear(all, `message.received:${m.sid}`, { word, at, proof: true, by: 'twilio' });
    }
    url = page.next_page_uri ? new URL(page.next_page_uri, 'https://api.twilio.com').href : null;
  }
}

type OptOut = { from?: string | null; to?: string | null; created_at?: string; messaging_profile_id?: string };
/** Telnyx's opt-out list. It doesn't clearly say which of from and to is the contact, so all of it is read and either counts. */
async function fromTelnyx(n: string, all: SaidById) {
  const get = async (i: number) => {
    const r = await telnyxApi<{ data?: OptOut[]; meta?: { total_pages?: number } }>(`/messaging_optouts?page[number]=${i}&page[size]=250&redaction_enabled=false`);
    if (!Array.isArray(r.data) || typeof r.meta?.total_pages !== 'number') throw new Error('no list of opt-outs');
    return { data: r.data, pages: r.meta.total_pages };
  };
  const one = await get(1);
  if (one.pages > PAGES.telnyx) throw new Error('too many opt-outs to read');
  const rest = await Promise.all(Array.from({ length: Math.max(0, one.pages - 1) }, (_, i) => get(i + 2)));
  for (const o of [one, ...rest].flatMap(p => p.data)) {
    if (!o.from || !o.to || [o.from, o.to].some(x => /^\+?\d*[*xX]+\d*$/.test(x))) throw new Error('an opt-out without its number');
    if (digits10(o.from) !== n && digits10(o.to) !== n) continue;
    hear(all, `optout:${o.messaging_profile_id ?? ''}:${o.from}:${o.to}:${o.created_at ?? ''}`, { word: 'stop', at: Date.parse(o.created_at ?? ''), proof: true });
  }
}

/** What the carriers know, from every one that is set up, whichever is sending. Throws when one can't be read in full: then
 *  nobody can tell, and the text is held. An empty answer adds nothing, so it never clears a STOP. */
export async function readCarriers(phone: string): Promise<SaidById> {
  const n = digits10(phone), all: SaidById = new Map();
  await Promise.all([twilioEnv() && fromTwilio(n, all), telnyxEnv() && fromTelnyx(n, all)]);
  return all;
}
