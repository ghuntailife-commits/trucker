// The team's Do Not Call numbers, one small row per number, so a call can be checked in one quick read (George,
// 2026-12-22: importing or handing over a number must not make it callable). The rows hold only the number and who marked
// it, are readable by the server and George alone, and are rebuilt from the saved lists every night. No new table.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { clearedIn, isSource, optOutsFrom, type Row } from './optOut';

/** Starts with dispatch-library so the database keeps it from managers too (supabase/live-manager.sql). */
export const OPTOUT_KEY = 'dispatch-library-dnc';
const META = 'built', BUSY = 'building', OWNER = 'george';
type Saved = { part: string; value: { at?: number; by?: string } };

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
async function saved(db: SupabaseClient): Promise<Saved[]> {
  const out: Saved[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('kv').select('part,value').eq('key', OPTOUT_KEY).order('part').range(from, from + 999);
    fail(error);
    out.push(...((data ?? []) as Saved[]));
    if (!data || data.length < 1000) return out;
  }
}
async function add(db: SupabaseClient, list: [string, { by: string }][], at: number) {
  for (let i = 0; i < list.length; i += 500) {
    fail((await db.from('kv').upsert(list.slice(i, i + 500).map(([part, v]) => ({ key: OPTOUT_KEY, part, owner: OWNER, value: { at, by: v.by }, updated_at: new Date(at).toISOString() })),
      { onConflict: 'key,part', ignoreDuplicates: true })).error);
  }
}
async function drop(db: SupabaseClient, nums: string[]) {
  for (let i = 0; i < nums.length; i += 200) fail((await db.from('kv').delete().eq('key', OPTOUT_KEY).in('part', nums.slice(i, i + 200))).error);
}
type Where = { key: string; part: string };
/** Reads the saved lists an opt-out can come from, or only which parts there are. */
async function sources<T extends Where>(db: SupabaseClient, columns: 'key,part,value' | 'key,part', size: number): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await db.from('kv').select(columns).or('key.like.dispatch-agent-%,key.like.dispatch-inbox-%,key.like.dispatch-libreturn-%,key.eq.dispatch-library-v1')
      .neq('part', 'rest').order('key').order('part').range(from, from + size - 1);
    fail(error);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < size) return out;
  }
}
const readSources = (db: SupabaseClient) => sources<Row>(db, 'key,part,value', 100);
/** Lists are saved while they are being read, which can make a page skip one. True when nothing was missed. */
async function sawAll(db: SupabaseClient, rows: Row[]) {
  const id = (r: Where) => `${r.key} ${r.part}`, seen = new Set(rows.map(id));
  return (await sources<Where>(db, 'key,part', 1000)).every(r => seen.has(id(r)));
}

export type CallCheck = 'ok' | 'blocked' | 'unknown';
/** May this number be called? One quick read. 'ok' only when the team's list is complete and the number is not on it; a
 *  slow, failed or unfinished check is 'unknown', and nothing is dialed on that (George, 2026-12-22). Never throws. */
export async function checkCall(db: SupabaseClient, phone: string, ms = 4000): Promise<CallCheck> {
  const n = digits10(phone);
  if (n.length !== 10) return 'unknown';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = (async (): Promise<CallCheck> => {
    const { data, error } = await db.from('kv').select('part').eq('key', OPTOUT_KEY).in('part', [n, META]);
    fail(error);
    const parts = new Set(((data ?? []) as { part: string }[]).map(r => r.part));
    return parts.has(n) ? 'blocked' : parts.has(META) ? 'ok' : 'unknown';
  })().catch((): CallCheck => 'unknown');
  const slow = new Promise<CallCheck>(r => { timer = setTimeout(() => r('unknown'), ms); });
  return Promise.race([look, slow]).finally(() => clearTimeout(timer));
}
/** What a refused caller hears. */
export const REFUSED: Record<'blocked' | 'unknown', string> = {
  blocked: 'This number is on Do Not Call. The call was not placed.',
  unknown: 'Dispatch could not check Do Not Call, so the call was not placed. Please try again.',
};

/** Builds the team's list when there is none yet. One request reads every list; the others are told it isn't ready. */
export async function prepare(db: SupabaseClient, now = Date.now()): Promise<void> {
  const { data, error } = await db.from('kv').select('part,value').eq('key', OPTOUT_KEY).in('part', [META, BUSY]);
  fail(error);
  const rows = (data ?? []) as Saved[];
  if (rows.some(r => r.part === META)) return;
  if (rows.some(r => r.part === BUSY && (r.value?.at ?? 0) > now - 120_000)) throw new Error('Do Not Call is being prepared');
  fail((await db.from('kv').upsert({ key: OPTOUT_KEY, part: BUSY, owner: OWNER, value: { at: now }, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
  try {
    for (let k = 0; k < 3; k++) if ((await rebuildOptOuts(db, await readSources(db), now)).complete) return;
    throw new Error('Do Not Call could not be prepared');
  } catch (e) { await drop(db, [BUSY]).catch(() => {}); throw e; }   // the next request may try right away
}
/** After a check that could not say: builds the list if that was the reason, so the agent's next try can go through. */
export const prepareLater = (db: SupabaseClient) => prepare(db).catch(e => console.error('optout prepare', (e as Error).message));
/** Which of these numbers are on Do Not Call. Says nothing about whose contact it is. Throws when it can't tell. */
export async function blockedAmong(db: SupabaseClient, nums: string[], now = Date.now()): Promise<string[]> {
  await prepare(db, now);
  const on = new Set((await saved(db)).map(r => r.part));
  return [...new Set(nums.map(digits10))].filter(n => n.length === 10 && on.has(n));
}
export const addOptOuts = (db: SupabaseClient, nums: string[], by: string, now = Date.now()) =>
  add(db, [...new Set(nums.map(digits10))].filter(n => n.length === 10).map(n => [n, { by }]), now);
/** Adds what the saved lists hold, and takes off only what George cleared in the library. The list counts as ready only
 *  after every saved list was read. A number no list explains any more stays on: its contact may have been deleted. */
export async function rebuildOptOuts(db: SupabaseClient, rows: Row[], now = Date.now()) {
  const from = rows.filter(r => isSource(r.key) && r.part !== 'rest');
  if (!from.some(r => r.key.startsWith('dispatch-agent-'))) throw new Error('No saved lists to read Do Not Call from');
  const want = optOutsFrom(from), cleared = clearedIn(from), have = await saved(db), known = new Set(have.map(r => r.part));
  await add(db, [...want].filter(([n]) => !known.has(n)), now);
  const complete = await sawAll(db, from);
  if (!complete) return { numbers: want.size, dropped: 0, complete };
  const old = have.filter(r => cleared.has(r.part) && !want.has(r.part) && (r.value?.at ?? 0) < now - 3_600_000).map(r => r.part);
  await drop(db, old);
  fail((await db.from('kv').upsert({ key: OPTOUT_KEY, part: META, owner: OWNER, value: { at: now }, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
  return { numbers: want.size, dropped: old.length, complete };
}
/** An Undo, or George's Clear in the library, may have freed these numbers: look at the lists again. A number anything
 *  still holds stays on, whoever asks, and an agent can only take back their own mark from the last day. */
export async function recheckOptOuts(db: SupabaseClient, nums: string[], who: { by: string; admin?: boolean }, now = Date.now()): Promise<string[]> {
  const list = nums.map(digits10).filter(n => n.length === 10), rows = await readSources(db);
  if (!list.length || !await sawAll(db, rows)) return list;
  const want = optOutsFrom(rows), have = new Map((await saved(db)).map(r => [r.part, r.value]));
  const free = list.filter(n => !want.has(n) && (who.admin || (have.get(n)?.by === who.by && (have.get(n)?.at ?? 0) > now - 86_400_000)));
  await drop(db, free);
  return list.filter(n => have.has(n) && !free.includes(n));
}
