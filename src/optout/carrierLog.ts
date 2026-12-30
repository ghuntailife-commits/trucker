// Carrier history can catch a STOP that Dispatch could not save. Manual sends and appointment
// reminders can use partial records if a carrier fails. The team's own DNC and STOP checks are mandatory for every send.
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
    let incomplete = false;
    for (const m of page.messages) {
      if (!m || typeof m.from !== 'string') { incomplete = true; continue; }
      if (m.direction !== 'inbound' || digits10(m.from) !== n) continue;
      if (typeof m.body !== 'string') { incomplete = true; continue; }
      if (!m.sid) incomplete = true;
      const word = stopWord(m.body), at = Date.parse(m.date_created ?? '');
      if (word) hear(all, m.sid ? `message.received:${m.sid}` : `unidentified:${m.date_created ?? ''}`, { word, at, proof: true, by: 'twilio' });
    }
    if (incomplete) throw new Error('a text without its words');
    url = page.next_page_uri ? new URL(page.next_page_uri, 'https://api.twilio.com').href : null;
  }
}

type OptOut = { from?: string | null; to?: string | null; created_at?: string; messaging_profile_id?: string };
/** Telnyx's opt-out list. It doesn't clearly say which of from and to is the contact, so all of it is read and either counts. */
async function fromTelnyx(n: string, all: SaidById) {
  const get = async (i: number) => {
    const r = await telnyxApi<{ data?: OptOut[]; meta?: { total_pages?: number } }>(`/messaging_optouts?page[number]=${i}&page[size]=250&redaction_enabled=false`);
    if (!Array.isArray(r.data)) throw new Error('no list of opt-outs');
    // Collect matches before checking pagination. A missing count or a broken later page
    // must never discard a STOP we already received.
    let incomplete = false;
    for (const o of r.data) {
      const from = typeof o?.from === 'string' ? o.from : '', to = typeof o?.to === 'string' ? o.to : '';
      if (!from || !to || [from, to].some(x => /^\+?\d*[*xX]+\d*$/.test(x))) incomplete = true;
      if (digits10(from) !== n && digits10(to) !== n) continue;
      hear(all, `optout:${o.messaging_profile_id ?? ''}:${from}:${to}:${o.created_at ?? ''}`, { word: 'stop', at: Date.parse(o.created_at ?? ''), proof: true });
    }
    if (incomplete) throw new Error('an opt-out without its number');
    const pages = r.meta?.total_pages;
    if (typeof pages !== 'number' || !Number.isSafeInteger(pages) || pages < 0) throw new Error('no opt-out page count');
    return pages;
  };
  const pages = await get(1);
  if (pages > PAGES.telnyx) throw new Error('too many opt-outs to read');
  const rest = await Promise.allSettled(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => get(i + 2)));
  if (rest.some(r => r.status === 'rejected')) throw new Error('incomplete opt-out pages');
}

/** Keep independent results even if another carrier is unavailable. The caller takes a snapshot
 *  at its deadline so a late response cannot change consent during a send. */
export async function readCarriers(phone: string, all: SaidById): Promise<boolean> {
  const n = digits10(phone);
  const results = await Promise.allSettled([twilioEnv() && fromTwilio(n, all), telnyxEnv() && fromTelnyx(n, all)]);
  return results.every(r => r.status === 'fulfilled');
}
