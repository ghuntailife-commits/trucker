// The team's Do Not Call numbers, one small row per number, so a call can be checked in one quick read (George,
// 2026-12-22: importing or handing over a number must not make it callable). The rows hold only the number and who marked
// it, are readable by the server and George alone, and are rebuilt from the saved lists every night. No new table.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { optOutsFrom, type Row } from './optOut';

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
/** The lists an opt-out can come from. */
async function sources(db: SupabaseClient): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 100) {
    const { data, error } = await db.from('kv').select('key,part,value').or('key.like.dispatch-agent-%,key.eq.dispatch-library-v1').neq('part', 'rest').order('key').order('part').range(from, from + 99);
    fail(error);
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < 100) return out;
  }
}

/** Is this number on Do Not Call for anyone on the team? One row read, for the moment a call is placed. */
export async function isOptedOut(db: SupabaseClient, phone: string): Promise<boolean> {
  const n = digits10(phone);
  if (n.length !== 10) return false;
  const { data, error } = await db.from('kv').select('part').eq('key', OPTOUT_KEY).eq('part', n).maybeSingle();
  fail(error);
  return !!data;
}
/** Which of these numbers are on Do Not Call. Says nothing about whose contact it is. */
export async function blockedAmong(db: SupabaseClient, nums: string[], now = Date.now()): Promise<string[]> {
  let rows = await saved(db);
  if (!rows.some(r => r.part === META)) {   // first use: one request reads every list, the others wait for it
    if (rows.some(r => r.part === BUSY && (r.value?.at ?? 0) > now - 120_000)) throw new Error('Do Not Call is being prepared');
    fail((await db.from('kv').upsert({ key: OPTOUT_KEY, part: BUSY, owner: OWNER, value: { at: now }, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
    await rebuildOptOuts(db, await sources(db), now);
    rows = await saved(db);
  }
  const on = new Set(rows.map(r => r.part));
  return [...new Set(nums.map(digits10))].filter(n => n.length === 10 && on.has(n));
}
export const addOptOuts = (db: SupabaseClient, nums: string[], by: string, now = Date.now()) =>
  add(db, [...new Set(nums.map(digits10))].filter(n => n.length === 10).map(n => [n, { by }]), now);
/** Makes the rows match the saved lists. Numbers marked after `now` (while this ran) are left alone. */
export async function rebuildOptOuts(db: SupabaseClient, rows: Row[], now = Date.now()) {
  const want = optOutsFrom(rows), have = await saved(db), known = new Set(have.map(r => r.part));
  await add(db, [...want].filter(([n]) => !known.has(n)), now);
  const old = have.filter(r => r.part !== META && !want.has(r.part) && r.part !== BUSY && (r.value?.at ?? 0) < now - 3_600_000).map(r => r.part);
  await drop(db, old);
  fail((await db.from('kv').upsert({ key: OPTOUT_KEY, part: META, owner: OWNER, value: { at: now }, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
  return { numbers: want.size, dropped: old.length };
}
/** An Undo, or George's Clear in the library, may have freed these numbers: look at the lists again. A number anything
 *  still holds stays on Do Not Call, whoever asks. */
export async function recheckOptOuts(db: SupabaseClient, nums: string[]): Promise<string[]> {
  const want = optOutsFrom(await sources(db)), list = nums.map(digits10).filter(n => n.length === 10);
  await drop(db, list.filter(n => !want.has(n)));
  return list.filter(n => want.has(n));
}
