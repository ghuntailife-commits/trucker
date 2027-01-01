// The team's Do Not Call numbers, one small row per number, so a call can be checked in one quick read (George,
// 2026-12-22: importing or handing over a number must not make it callable). The rows hold only the number and who marked
// it, are readable by the server and George alone, and are rebuilt from the saved lists every night. No new table.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import type { Contact } from '../rules/types';
import { clearedIn, isSource, optedOut, optOutNumbers, optOutsFrom, type Lift, type Row } from './optOut';
import { dncSince, mayLift } from './mark';

/** Starts with dispatch-library so the database keeps it from managers too (supabase/live-manager.sql). */
export const OPTOUT_KEY = 'dispatch-library-dnc';
export const LIFT_KEY = 'dispatch-library-dnclift';
const META = 'built', BUSY = 'building', OWNER = 'george';
type Saved = { part: string; value: { at?: number; by?: string } };

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
const saved = (db: SupabaseClient) => all<Saved>(db, OPTOUT_KEY);
const readLifts = async (db: SupabaseClient) => (await all<{ value: Lift }>(db, LIFT_KEY)).map(r => r.value);
async function all<T>(db: SupabaseClient, key: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('kv').select('part,value').eq('key', key).order('part').range(from, from + 999);
    fail(error);
    out.push(...((data ?? []) as T[]));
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
  const lifts = await readLifts(db), want = optOutsFrom(from, lifts), cleared = clearedIn(from), have = await saved(db), known = new Set(have.map(r => r.part));
  await add(db, [...want].filter(([n]) => !known.has(n)), now);
  const complete = await sawAll(db, from);
  if (!complete) return { numbers: want.size, dropped: 0, complete };
  const old = have.filter(r => !want.has(r.part) && ((cleared.has(r.part) && (r.value?.at ?? 0) < now - 3_600_000) || lifts.some(l => covers(l, r)))).map(r => r.part);
  await drop(db, old);
  fail((await db.from('kv').upsert({ key: OPTOUT_KEY, part: META, owner: OWNER, value: { at: now }, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
  return { numbers: want.size, dropped: old.length, complete };
}
/** This lift is about this row: it came after the mark, and an agent's own lift never reaches someone else's. */
const covers = (l: Lift, r: Saved) => l.nums.includes(r.part) && (r.value?.at ?? 0) <= l.at && (l.admin || r.value?.by === l.by);
async function parts(db: SupabaseClient, key: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 50) {
    const { data, error } = await db.from('kv').select('key,part,value').eq('key', key).neq('part', 'rest').order('part').range(from, from + 49);
    fail(error);
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < 50) return out;
  }
}
const contactsIn = (rows: Row[]) => rows.filter(r => r.part.startsWith('c:') && Array.isArray(r.value)).flatMap(r => r.value as Contact[]);
export type LiftAnswer = { still: string[] } | { error: string; status: number };
/** Takes a contact's Do Not Call mark off for the whole team. Decided on the saved list, not on what the screen says, and
 *  written down before any number is freed. `still` = numbers something else keeps on Do Not Call. A STOP text is apart
 *  from this and keeps blocking texts. */
export async function liftOptOut(db: SupabaseClient, o: { agent: string; contactId: string; reason: string }, who: { by: string; byName: string; admin: boolean }, now = Date.now()): Promise<LiftAnswer> {
  const c = contactsIn(await parts(db, `dispatch-agent-${o.agent}`)).find(x => x.id === o.contactId);
  if (!c) return { error: 'That contact is no longer on this list.', status: 404 };
  if (!optedOut(c)) return { error: 'The Do Not Call mark isn’t saved yet. Try again in a few seconds.', status: 409 };
  if (!mayLift(c, { id: who.by, admin: who.admin }, now)) return { error: 'Only George can take this one off Do Not Call.', status: 403 };
  const nums = [...optOutNumbers([c], false)], at = Math.max(now, dncSince(c) ?? 0);
  const value: Lift = { at, agent: o.agent, contactId: c.id, name: `${c.first} ${c.last}`.trim(), list: c.list, nums, markedAt: dncSince(c), ...who, reason: o.reason };
  fail((await db.from('kv').upsert({ key: LIFT_KEY, part: `${o.agent}|${c.id}|${at}`, owner: OWNER, value, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' })).error);
  for (let k = 0; k < 3; k++) {
    const rows = await readSources(db);
    if (!await sawAll(db, rows)) continue;
    const want = optOutsFrom(rows, await readLifts(db)), have = (await saved(db)).filter(r => nums.includes(r.part));
    const free = have.filter(r => !want.has(r.part) && covers(value, r)).map(r => r.part);
    await drop(db, free);
    return { still: have.map(r => r.part).filter(n => !free.includes(n)) };
  }
  return { still: nums };   // lists kept changing: blocked until tonight's check
}
export interface HeldDnc { agent: string; contact: Contact }
/** For George: who is on Do Not Call on an agent's list right now, and the latest marks taken off, newest first. */
export async function reviewOptOuts(db: SupabaseClient, agents: string[]): Promise<{ held: HeldDnc[]; lifts: Lift[] }> {
  const lifts = (await readLifts(db)).sort((a, b) => a.at - b.at), at = new Map(lifts.map(l => [`${l.agent}|${l.contactId}`, l.at]));
  const held: HeldDnc[] = [];
  for (const agent of agents) for (const c of contactsIn(await parts(db, `dispatch-agent-${agent}`)))
    if (optedOut(c) && (at.get(`${agent}|${c.id}`) ?? -1) < (dncSince(c) ?? 0)) held.push({ agent, contact: c });
  return { held: held.sort((a, b) => (dncSince(b.contact) ?? 0) - (dncSince(a.contact) ?? 0)), lifts: lifts.reverse().slice(0, 100) };
}
/** An Undo, or George's Clear in the library, may have freed these numbers: look at the lists again. A number anything
 *  still holds stays on, whoever asks, and an agent can only take back their own mark from the last day. */
export async function recheckOptOuts(db: SupabaseClient, nums: string[], who: { by: string; admin?: boolean }, now = Date.now()): Promise<string[]> {
  const list = nums.map(digits10).filter(n => n.length === 10), rows = await readSources(db);
  if (!list.length || !await sawAll(db, rows)) return list;
  const want = optOutsFrom(rows, await readLifts(db)), have = new Map((await saved(db)).map(r => [r.part, r.value]));
  const free = list.filter(n => !want.has(n) && (who.admin || (have.get(n)?.by === who.by && (have.get(n)?.at ?? 0) > now - 86_400_000)));
  await drop(db, free);
  return list.filter(n => have.has(n) && !free.includes(n));
}
