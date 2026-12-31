// Replies Twilio got but could not hand to Dispatch (George, 2026-12-30): found by comparing Twilio's own text log with the
// saved texts, and saved the way /api/twilio/sms-in would have, at the time Twilio got them. Nothing is sent to anyone.
// Tested in test/missedTexts.test.ts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { teamSettings } from '../live/server';
import { keepConsent, keepText, saidIn } from '../optout/consent';
import { lastAgentFor, twilioApi } from './server';
import { inboundRow } from './sms';

type Msg = { sid?: string; direction?: string; from?: string; to?: string; body?: string; num_media?: string; date_created?: string };
const PAGES = 30, CHUNK = 200;
export type Missed = { looked: number; missing: number; stops: number; oldest: string | null; newest: string | null; byDay: Record<string, number>; saved: number; failed: number };

/** Texts from people since that day which Dispatch never saved. Throws when Twilio's log can't all be read. */
export async function findMissed(db: SupabaseClient, since: string): Promise<{ looked: number; list: Msg[] }> {
  const all: Msg[] = [];
  let url: string | null = `/Messages.json?DateSent%3E=${since}&PageSize=1000`;
  for (let i = 0; url; i++) {
    if (i >= PAGES) throw new Error('Too many texts since then. Pick a later day.');
    const page: { messages?: Msg[]; next_page_uri?: string | null } = await twilioApi(url);
    if (!Array.isArray(page.messages)) throw new Error('Twilio did not send its list of texts.');
    all.push(...page.messages.filter(m => m.direction === 'inbound' && m.sid && Number.isFinite(Date.parse(m.date_created ?? ''))));
    url = page.next_page_uri ? new URL(page.next_page_uri, 'https://api.twilio.com').href : null;
  }
  const have = new Set<string>();
  for (let i = 0; i < all.length; i += CHUNK) {
    const { data, error } = await db.from('quo_events').select('id').in('id', all.slice(i, i + CHUNK).map(m => `message.received:${m.sid}`));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { id: string }[]) have.add(r.id);
  }
  const list = all.filter(m => !have.has(`message.received:${m.sid}`)).sort((a, b) => Date.parse(a.date_created!) - Date.parse(b.date_created!));
  return { looked: all.length, list };
}

const rowOf = (m: Msg, agent: string | null, media: string[] = []) => inboundRow({ MessageSid: m.sid!, From: m.from ?? '', To: m.to ?? '', Body: m.body ?? '', NumMedia: m.num_media ?? '0',
  ...Object.fromEntries(media.map((u, i) => [`MediaUrl${i}`, u])) }, agent, m.date_created);

/** Counts the missing texts and, when `save`, adds them. Only counts and days come back, never who or what. */
export async function recoverMissed(db: SupabaseClient, since: string, save: boolean): Promise<Missed> {
  const { looked, list } = await findMissed(db, since);
  const day = (m: Msg) => new Date(m.date_created!).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const out: Missed = { looked, missing: list.length, stops: 0, oldest: list[0]?.date_created ?? null, newest: list.at(-1)?.date_created ?? null, byDay: {}, saved: 0, failed: 0 };
  for (const m of list) { out.byDay[day(m)] = (out.byDay[day(m)] ?? 0) + 1; if (saidIn(rowOf(m, null)!)?.word === 'stop') out.stops++; }
  if (!save || !list.length) return out;
  const team = await teamSettings(db);
  for (const m of list) {
    try {
      const pics = Number(m.num_media ?? 0) ? await twilioApi<{ media_list?: { uri?: string }[] }>(`/Messages/${m.sid}/Media.json`).then(r => (r.media_list ?? []).flatMap(x => (x.uri ? [`https://api.twilio.com${x.uri.replace(/\.json$/, '')}`] : [])), () => []) : [];
      const agent = await lastAgentFor(db, team, m.from ?? '') ?? team?.agents.find(a => a.role === 'admin' && a.twilio)?.id ?? null;
      const row = rowOf(m, agent, pics)!;
      await keepConsent(db, row); await keepText(db, row);
      out.saved++;
    } catch (e) { out.failed++; console.error('missed text not saved:', (e as Error).message); }
  }
  return out;
}
