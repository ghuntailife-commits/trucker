// Live storage: the same load/save calls the demo uses, but kept in the database, in parts (see parts.ts).
// Saves wait a moment so a burst of clicks becomes one save, and only parts that changed are sent.
import { db } from './supabase';
import { split, join, ownerOf, mergePart } from './parts';

const lastSaved = new Map<string, Map<string, string>>();   // key → part → JSON as last saved or loaded
const pending = new Map<string, unknown>(), timers = new Map<string, ReturnType<typeof setTimeout>>();

export type SaveStatus = { state: 'saved' | 'saving' | 'failed'; at: number; error?: string };
let status: SaveStatus = { state: 'saved', at: Date.now() };
const listeners = new Set<(s: SaveStatus) => void>();
export function onSaveStatus(f: (s: SaveStatus) => void) { listeners.add(f); f(status); return () => { listeners.delete(f); }; }
export function setStatus(s: SaveStatus) { status = s; listeners.forEach(f => f(s)); }

export async function liveLoad<T>(key: string): Promise<T | null> {
  const rows: { part: string; value: unknown }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('kv').select('part,value').eq('key', key).range(from, from + 999);
    if (error) throw new Error(`Could not load ${key}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  if (!rows.length) { lastSaved.set(key, new Map()); return null; }
  const parts = Object.fromEntries(rows.map(r => [r.part, r.value]));
  lastSaved.set(key, new Map(rows.map(r => [r.part, JSON.stringify(r.value)])));
  return join(parts) as T;
}

/** Writes now and reports how it went. `owner` defaults to the person the key belongs to. */
export async function writeNow(key: string, value: unknown, owner = ownerOf(key)): Promise<{ sent: number; removed: number }> {
  const parts = split(value, key);
  const before = lastSaved.get(key) ?? new Map<string, string>();
  const now = new Map(Object.entries(parts).map(([p, v]) => [p, JSON.stringify(v)]));
  const changed = [...now].filter(([p, j]) => before.get(p) !== j);
  let gone = [...before.keys()].filter(p => !now.has(p));
  // what the database has now for the parts we are about to write: if someone else wrote one since we last did,
  // merge instead of saving over them
  // agents added on the server (a sign-up approved from George's email, a manager's Add agent) since this screen loaded
  // the team settings are kept, not saved over (George, 2026-12-14)
  if (key === 'trucker-team-v1' && changed.some(([p]) => p === 'all')) {
    const { data } = await db().from('kv').select('value').eq('key', key).eq('part', 'all').maybeSingle();
    parts.all = keepNewAgents(before.has('all') ? JSON.parse(before.get('all')!) : null, parts.all, data?.value);
  }
  const touch = [...changed.map(([p]) => p), ...gone].filter(p => p.startsWith('c:') || p.startsWith('l:'));
  if (touch.length) {
    const server = new Map<string, string>();
    for (let i = 0; i < touch.length; i += 50) {
      const { data, error } = await db().from('kv').select('part,value').eq('key', key).in('part', touch.slice(i, i + 50));
      if (error) throw new Error(error.message);
      for (const r of data ?? []) server.set(r.part, JSON.stringify(r.value));
    }
    for (const [p] of changed) {
      const sv = server.get(p);
      if (sv === undefined || sv === before.get(p) || sv === now.get(p)) continue;
      parts[p] = mergePart(p, before.has(p) ? JSON.parse(before.get(p)!) : [], parts[p], JSON.parse(sv));
    }
    // a list someone else changed since we loaded it is not ours to delete
    gone = gone.filter(p => !server.has(p) || server.get(p) === before.get(p));
  }
  const stamp = new Date().toISOString();
  // send in batches so no single request is too big
  let batch: { key: string; part: string; owner: string; value: unknown; updated_at: string }[] = [], size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const { error } = await db().from('kv').upsert(batch, { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    batch = []; size = 0;
  };
  for (const [p, j] of changed) {
    batch.push({ key, part: p, owner, value: parts[p], updated_at: stamp }); size += j.length;
    if (size > 2_000_000) await flush();
  }
  await flush();
  if (gone.length) {
    const { error } = await db().from('kv').delete().eq('key', key).in('part', gone);
    if (error) throw new Error(error.message);
  }
  lastSaved.set(key, now);
  return { sent: changed.length, removed: gone.length };
}

let me: { id: string; admin: boolean; manager?: boolean } | null = null;
/** Who is signed in: saves to someone else's data are skipped unless the admin is signed in. */
export function setMe(id: string, admin: boolean, manager = false) { me = { id, admin, manager }; }
/** The signed-in person's agent id (live), or null in the demo. */
export const signedInAs = () => me?.id ?? null;

/** Whether whoever is signed in may save this key. A manager saves any agent's lists, never George's or the team's shared settings. */
export function maySave(key: string): boolean {
  if (!me) return false;
  const owner = ownerOf(key);
  return me.admin || owner === me.id || (!!me.manager && owner !== 'george' && owner !== 'shared');
}
// one write at a time per key, and a failed one is tried again with the newest copy, so an older copy never lands after a newer one
const newest = new Map<string, unknown>();
const writing = new Map<string, Promise<unknown>>();
function inTurn(key: string, value: unknown): Promise<unknown> {
  const p = (writing.get(key) ?? Promise.resolve()).catch(() => {}).then(() => writeNow(key, value));
  writing.set(key, p);
  return p;
}

/** Saves at once and waits for the database to have it. Throws when it doesn't; the copy is then kept and tried again. */
export async function liveSaveNow(key: string, value: unknown): Promise<void> {
  if (!maySave(key)) throw new Error('Not allowed to save this.');
  const t = timers.get(key); if (t) clearTimeout(t);
  timers.delete(key); pending.delete(key); newest.set(key, value);
  setStatus({ state: 'saving', at: Date.now() });
  try { await inTurn(key, value); if (!timers.size) setStatus({ state: 'saved', at: Date.now() }); }
  catch (e) { if (!pending.has(key)) liveSave(key, newest.get(key)); setStatus({ state: 'failed', at: Date.now(), error: (e as Error).message }); throw e; }
}

export function liveSave(key: string, value: unknown) {
  if (!maySave(key)) return;
  pending.set(key, value); newest.set(key, value);
  if (timers.has(key)) return;
  setStatus({ state: 'saving', at: Date.now() });
  timers.set(key, setTimeout(async function run() {
    timers.delete(key);
    const v = pending.get(key);
    pending.delete(key);
    try {
      await inTurn(key, v);
      if (!timers.size) setStatus({ state: 'saved', at: Date.now() });
    } catch (e) {
      // keep the latest copy and try again shortly
      if (!pending.has(key)) pending.set(key, newest.get(key));
      setStatus({ state: 'failed', at: Date.now(), error: (e as Error).message });
      if (!timers.has(key)) timers.set(key, setTimeout(run, 5000));
    }
  }, 1200));
}

// changes on their way to another agent (changeQueue.ts) count as unsaved too
let sending = 0;
export const holdOpen = (by: 1 | -1) => { sending += by; };
/** True while something is still waiting to be saved (the page warns before closing). */
export const unsaved = () => timers.size > 0 || pending.size > 0 || sending > 0;
// A tel:/sms:/mailto: link hands off to the phone app (Quo) without leaving Dispatch, but Chrome still asks "Leave site?"
// when a save is pending (Bradley, 2026-12-01: every Quo call right after a result). Those links don't count as leaving.
let externalAt = 0;
const EXTERNAL = /^(tel|sms|mailto|openphone|quo):/i;
/** Opens a tel:/sms: link in the phone app without the "Leave site?" warning. */
export function openExternal(href: string) {
  externalAt = Date.now();
  try { const a = document.createElement('a'); a.href = href; a.rel = 'noopener'; a.click(); } catch { /* the number is on screen */ }
}
if (typeof window !== 'undefined') {
  document.addEventListener('click', e => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (a && EXTERNAL.test(a.getAttribute('href') ?? '')) externalAt = Date.now();
  }, true);
  window.addEventListener('beforeunload', e => { if (unsaved() && Date.now() - externalAt > 3000) e.preventDefault(); });
}

type TeamLike = { agents?: { id: string }[] } | null | undefined;
/** Agents on the server's copy that this screen neither has nor had when it last saved: someone else added them. */
export function keepNewAgents(base: TeamLike, mine: unknown, theirs: TeamLike): unknown {
  const m = mine as TeamLike;
  if (!m?.agents || !theirs?.agents) return mine;
  const had = new Set([...(base?.agents ?? []).map(a => a.id), ...m.agents.map(a => a.id)]);
  const extra = theirs.agents.filter(a => !had.has(a.id));
  return extra.length ? { ...m, agents: [...m.agents, ...extra] } : mine;
}
