// Every outbound text is checked right before it goes (George, 2026-12-23, D7): a number on the team's Do Not Call list,
// or one that texted STOP, is refused; when Dispatch can't tell, the text is HELD (not sent) and the agent is told to try
// again. Nothing sends itself later. The same text is never delivered twice: each send claims a row first.
// Used by src/twilio/sendText.ts (screen, Claude connector, reminders) and app/api/quo/send. Tested in test/textGate.test.ts.
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { readCarriers } from './carrierLog';
import { hear, holds, isStopped, keepSaid, readKept, readSaid, type SaidById } from './consent';
import { checkCall, prepareLater } from './server';

export type TextCheck = 'ok' | 'blocked' | 'stop' | 'unknown';

/** The answer, or `late` when it takes too long. */
async function inTime<T, L>(ms: number, p: Promise<T>, late: L): Promise<T | L> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<L>(r => { timer = setTimeout(() => r(late), ms); })]).finally(() => clearTimeout(timer));
}

/** May this number be texted right now? 'unknown' means hold it: the list is slow, broken or not built yet. Never throws.
 *  This takes a moment, so a send asks `lastLook` too, with the same `all`. */
export async function checkText(db: SupabaseClient, phone: string, ms = 4000, all: SaidById = new Map(), mode: 'strict' | 'manual' = 'strict'): Promise<TextCheck> {
  const n = digits10(phone);
  if (n.length !== 10) return 'unknown';
  const said = readSaid(db, n, all).then(async all => ({ all, stop: await isStopped(all) })).catch(() => null);
  const [dnc, own] = await inTime(ms, Promise.all([checkCall(db, n, ms), said]), ['unknown', null] as const);
  if (dnc === 'blocked') return 'blocked';
  if (own?.stop) return 'stop';
  if (dnc === 'unknown') { prepareLater(db); return 'unknown'; }   // builds the list if that was why, so Try again works
  if (!own) return 'unknown';
  // the carriers' own records (George, 2026-12-29; carrierLog.ts): the only place a STOP is when nothing could be saved
  const partial: SaidById = new Map();
  const complete = await inTime(ms, readCarriers(n, partial).catch(() => false), false);
  if (!complete) {
    console.warn('text check: incomplete carrier history', mode);
    if (mode !== 'manual') return 'unknown';
  }
  // A partial log can add STOPs but must never grant permission via START.
  const theirs = new Map([...partial].filter(([, s]) => complete || s.word === 'stop'));
  return inTime(ms, (async () => {
    const known = new Set(own.all.keys());
    for (const [id, s] of theirs) hear(own.all, id, s);
    const stop = await isStopped(own.all);
    // a STOP only the carrier had is kept from now on
    if (stop) await Promise.all([...theirs].filter(([id, s]) => s.word === 'stop' && !known.has(id)).map(([id, s]) => keepSaid(db, n, id, s)));
    return stop ? 'stop' as const : 'ok' as const;
  })().catch(e => { console.error('text check, carrier records:', (e as Error).message); return 'unknown' as const; }), 'unknown');
}

/** The very last step before a text is handed to a carrier or Quo: a STOP or Do Not Call saved while the carriers were read
 *  and the send was claimed still holds it (Codex, 2026-12-29). Only Dispatch's own records, so it is quick; `all` = what
 *  checkText learned, so a START it confirmed still counts. A STOP is saved in its small row first, so that is read last. */
export async function lastLook(db: SupabaseClient, phone: string, all: SaidById, ms = 4000): Promise<TextCheck> {
  const n = digits10(phone);
  return inTime(ms, (async (): Promise<TextCheck> => {
    const [dnc] = await Promise.all([checkCall(db, n, ms), readSaid(db, n, all)]);
    if (dnc !== 'ok') return dnc;
    await readKept(db, n, all);
    return holds(all) ? 'stop' : 'ok';
  })().catch(e => { console.error('text last look:', (e as Error).message); return 'unknown' as const; }), 'unknown');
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

/** The one row a send is known by. With a key (a reminder, a connector's idempotencyKey) the key alone decides; without one,
 *  the same words from this agent to the same number. Pure. */
export const oncePart = (agent: string, o: { key?: string; to: string; words: string }) =>
  (o.key ? `${agent}:k:${hash(o.key)}` : `${agent}:t:${hash(`${digits10(o.to)}|${o.words.trim()}`)}`);

/** `sent`: that text went out. `unsure`: it is on its way, or the carrier never said whether it took it. */
export type Claim = { ok: true; done: (id: string) => Promise<void>; unsure: () => Promise<void>; undo: () => Promise<void> }
  | { ok: false; dup: true; state: 'sent' | 'unsure'; id?: string } | { ok: false; dup: false; error: string };

/** The carrier never clearly said yes or no, so the text may have gone. The claim stays, so a retry can't double it. */
export const UNSURE = 'Dispatch couldn\'t confirm whether this text went out. Check with them or wait 10 minutes before sending it again.';
/** Did the carrier clearly refuse? Only then is it safe to send again. No answer, a timeout or a carrier fault is not a no. */
export const refusedStatus = (status?: number) => status != null && status >= 400 && status < 500 && status !== 408;

/** Claims this send before anything goes to a carrier. There is one row per text, and the database lets one writer have it:
 *  a new row by its primary key, a row past its 10 minutes by a compare-and-set on its time. So two presses or two runs
 *  can't both send, whenever they land. Only a clear refusal gives the claim back. */
export async function claimText(db: SupabaseClient, agent: string, o: { key?: string; to: string; words: string }, now = Date.now()): Promise<Claim> {
  const held: Claim = { ok: false, dup: false, error: TEXT_REFUSED.unknown };
  const part = oncePart(agent, o), mark = new Date(now).toISOString(), value = { at: now, to: digits10(o.to) };
  const { error } = await db.from('kv').insert({ key: SENT_KEY, part, owner: agent, value, updated_at: mark });
  if (error) {
    if (error.code !== '23505') return held;
    const { data, error: e2 } = await db.from('kv').select('value,updated_at').eq('key', SENT_KEY).eq('part', part).maybeSingle();
    if (e2 || !data) return held;
    const was = data as { value: { at?: number; id?: string; sent?: boolean }; updated_at: string };
    const dup: Claim = { ok: false, dup: true, state: was.value?.sent ? 'sent' : 'unsure', id: was.value?.id };
    if (o.key || (was.value?.at ?? now) > now - SAME_TEXT_MS) return dup;
    const { data: won, error: e3 } = await db.from('kv').update({ value, updated_at: mark }).eq('key', SENT_KEY).eq('part', part).eq('updated_at', was.updated_at).select('part');
    if (e3) return held;
    if (!won?.length) return { ok: false, dup: true, state: 'unsure' };   // someone else took it a moment ago
  }
  // only this send's own claim is changed, never one taken after it
  const set = async (v: Record<string, unknown>) => { const { error: e } = await db.from('kv').update({ value: { ...value, ...v } }).eq('key', SENT_KEY).eq('part', part).eq('updated_at', mark); if (e) throw new Error(e.message); };
  return {
    ok: true,
    done: id => set({ sent: true, id }),
    unsure: () => set({ unsure: true }),
    undo: async () => { const { error: e } = await db.from('kv').delete().eq('key', SENT_KEY).eq('part', part).eq('updated_at', mark); if (e) throw new Error(e.message); },
  };
}

/** Claims are kept 30 days, so a connector's key or a reminder can't be used again by a late retry. */
export async function pruneClaims(db: SupabaseClient, now = Date.now()) {
  const { error } = await db.from('kv').delete().eq('key', SENT_KEY).lt('updated_at', new Date(now - 30 * 86_400_000).toISOString());
  if (error) throw new Error(error.message);
}
