// Every outbound text is checked right before it goes (George, 2026-12-23, D7): a number on the team's Do Not Call list,
// or one that texted STOP, is refused; when Dispatch can't tell, the text is HELD (not sent) and the agent is told to try
// again. Nothing sends itself later. The same text is never delivered twice: each send claims a row first.
// Used by src/twilio/sendText.ts (screen, Claude connector, reminders) and app/api/quo/send. Tested in test/textGate.test.ts.
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { optedOut, threadLines } from '../mcp/core';
import { checkCall, prepareLater } from './server';

export type TextCheck = 'ok' | 'blocked' | 'stop' | 'unknown';

/** Recent texts with this number, both ways, newest first. Throws when they can't be read. */
async function recentTexts(db: SupabaseClient, n: string) {
  const { data, error } = await db.from('quo_events').select('type,at,payload').in('phone', [n, `1${n}`, `+1${n}`])
    .in('type', ['message.sent', 'message.received']).order('at', { ascending: false }).limit(60);
  if (error) throw new Error(error.message);
  return threadLines((data ?? []) as { type: string; at: string; payload: Record<string, unknown> }[], 25);
}

/** May this number be texted right now? 'unknown' means hold it: the list is slow, broken or not built yet. Never throws. */
export async function checkText(db: SupabaseClient, phone: string, ms = 4000): Promise<TextCheck> {
  const n = digits10(phone);
  if (n.length !== 10) return 'unknown';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<'unknown'>(r => { timer = setTimeout(() => r('unknown'), ms); });
  const stop = recentTexts(db, n).then(l => optedOut(l)).catch(() => null);
  const [dnc, stopped] = await Promise.race([Promise.all([checkCall(db, n, ms), stop]), slow.then(() => ['unknown', null] as const)])
    .finally(() => clearTimeout(timer));
  if (dnc === 'blocked') return 'blocked';
  if (stopped) return 'stop';
  if (dnc === 'unknown') { prepareLater(db); return 'unknown'; }   // builds the list if that was why, so Try again works
  return stopped === null ? 'unknown' : 'ok';
}

/** What the agent is told. */
export const TEXT_REFUSED: Record<Exclude<TextCheck, 'ok'>, string> = {
  blocked: 'Not sent: this number is on Do Not Call.',
  stop: 'Not sent: this person texted STOP.',
  unknown: 'Not sent: Dispatch couldn\'t check Do Not Call just now. Nothing went out. Try again in a minute.',
};
export const textStatus = (c: Exclude<TextCheck, 'ok'>) => (c === 'unknown' ? 503 : 403);

export const SENT_KEY = 'dispatch-text-once';
/** A repeat of the same text to the same number inside this window is treated as the same send (double press, retry). */
export const SAME_TEXT_MS = 10 * 60_000;
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);

/** The claim rows a send is known by. With a key (a reminder, a connector's idempotencyKey) the key alone decides; without
 *  one, the same words to the same number in this or the last window. Pure. */
export function onceParts(agent: string, o: { key?: string; to: string; words: string }, now = Date.now()): { claim: string; also: string[] } {
  if (o.key) return { claim: `${agent}:k:${hash(o.key)}`, also: [] };
  const base = `${agent}:t:${hash(`${digits10(o.to)}|${o.words.trim()}`)}`, slot = Math.floor(now / SAME_TEXT_MS);
  return { claim: `${base}:${slot}`, also: [`${base}:${slot - 1}`] };
}

export type Claim = { ok: true; done: (id: string) => Promise<void>; undo: () => Promise<void> } | { ok: false; dup: true; id?: string } | { ok: false; dup: false; error: string };

/** Claims this send before anything goes to a carrier. A second claim for the same text loses (the database refuses the
 *  duplicate row), so two presses or two runs can't both send. A failed send gives the claim back so Try again works. */
export async function claimText(db: SupabaseClient, agent: string, o: { key?: string; to: string; words: string }, now = Date.now()): Promise<Claim> {
  const { claim, also } = onceParts(agent, o, now);
  if (also.length) {
    const { data, error } = await db.from('kv').select('value').eq('key', SENT_KEY).in('part', also);
    if (error) return { ok: false, dup: false, error: TEXT_REFUSED.unknown };
    const was = ((data ?? []) as { value: { at?: number; id?: string } }[]).find(r => (r.value?.at ?? 0) > now - SAME_TEXT_MS);
    if (was) return { ok: false, dup: true, id: was.value.id };
  }
  const { error } = await db.from('kv').insert({ key: SENT_KEY, part: claim, owner: agent, value: { at: now, to: digits10(o.to) }, updated_at: new Date(now).toISOString() });
  if (error) {
    if (error.code === '23505') {
      const { data } = await db.from('kv').select('value').eq('key', SENT_KEY).eq('part', claim).maybeSingle();
      return { ok: false, dup: true, id: (data?.value as { id?: string } | undefined)?.id };
    }
    return { ok: false, dup: false, error: TEXT_REFUSED.unknown };
  }
  return {
    ok: true,
    done: async id => { await db.from('kv').update({ value: { at: now, to: digits10(o.to), id } }).eq('key', SENT_KEY).eq('part', claim); },
    undo: async () => { await db.from('kv').delete().eq('key', SENT_KEY).eq('part', claim); },
  };
}

/** Claims older than a day are no longer needed (a reminder key is unique to its appointment anyway). */
export async function pruneClaims(db: SupabaseClient, now = Date.now()) {
  await db.from('kv').delete().eq('key', SENT_KEY).lt('updated_at', new Date(now - 86_400_000).toISOString());
}
