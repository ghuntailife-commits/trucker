// Training's rows in the database, server only. They belong to George's row owner, so an agent's own sign-in can't write
// them: a score or a sign-off only ever comes through app/api/training. Someone can still add a row under their own name
// before the server does, so a row with any other owner is never read, and the next save takes it over. Every change is
// read, changed, then written only if nobody else wrote in between, and tried again if they did.
import type { SupabaseClient } from '@supabase/supabase-js';
import { etDay } from '../ai/spend';
import { addLog, cleanLog, cleanSettings, emptyRecord, latch, type Log, type TrainRecord, type TrainSettings } from './record';

export const TRAIN_KEY = 'dispatch-training';
export const SETTINGS_KEY = 'dispatch-training-settings';
export const USE_KEY = 'dispatch-training-use';
const OWNER = 'george';

/** Changes one row. fn returns the new value, or null to leave it alone. */
export async function change<T>(db: SupabaseClient, key: string, part: string, fn: (was: T | undefined) => T | null): Promise<{ value: T; changed: boolean } | { error: string }> {
  for (let i = 0; i < 5; i++) {
    const { data, error } = await db.from('kv').select('value,updated_at,owner').eq('key', key).eq('part', part).maybeSingle();
    if (error) return { error: error.message };
    const ours = data?.owner === OWNER, was = ours ? data.value as T : undefined, next = fn(was);
    if (next === null) return { value: was as T, changed: false };
    const updated_at = new Date().toISOString();
    if (!data) {
      const { error: e } = await db.from('kv').insert({ key, part, owner: OWNER, value: next, updated_at });
      if (!e) return { value: next, changed: true };
      if (e.code !== '23505') return { error: e.message };   // 23505: someone added it first, so read it again
    } else {
      const mine = db.from('kv').update({ value: next, owner: OWNER, updated_at }).eq('key', key).eq('part', part);
      const { data: done, error: e } = await (ours ? mine.eq('updated_at', data.updated_at) : mine.eq('owner', data.owner)).select('part');
      if (e) return { error: e.message };
      if (done?.length) return { value: next, changed: true };
    }
  }
  return { error: 'Dispatch was busy saving something else. Try again.' };
}

const asRecord = (x: unknown): TrainRecord => ({ ...emptyRecord(), ...(x as TrainRecord | undefined) });
const read = (db: SupabaseClient, key: string, part: string) => db.from('kv').select('value').eq('key', key).eq('part', part).eq('owner', OWNER).maybeSingle();
export async function loadSettings(db: SupabaseClient): Promise<TrainSettings> {
  const { data, error } = await read(db, SETTINGS_KEY, 'all');
  if (error) throw new Error(error.message);
  return cleanSettings(data?.value);
}
export async function saveSettings(db: SupabaseClient, x: unknown) { const next = cleanSettings(x); return change<TrainSettings>(db, SETTINGS_KEY, 'all', () => next); }
export async function loadRecord(db: SupabaseClient, agent: string): Promise<TrainRecord> {
  const { data, error } = await read(db, TRAIN_KEY, agent);
  if (error) throw new Error(error.message);
  return asRecord(data?.value);
}
export async function loadRecords(db: SupabaseClient, agents: string[]): Promise<Map<string, TrainRecord>> {
  const { data, error } = await db.from('kv').select('part,value').eq('key', TRAIN_KEY).eq('owner', OWNER).in('part', agents);
  if (error) throw new Error(error.message);
  const got = new Map((data ?? []).map(r => [r.part as string, asRecord(r.value)]));
  return new Map(agents.map(a => [a, got.get(a) ?? emptyRecord()]));
}
export const changeRecord = (db: SupabaseClient, agent: string, fn: (r: TrainRecord) => TrainRecord | null) =>
  change<TrainRecord>(db, TRAIN_KEY, agent, was => fn(asRecord(was)));

/** Adds a finished practice to someone's record and checks off any path step it finishes. */
export async function logPractice(db: SupabaseClient, agent: string, steps: TrainSettings['steps'], x: Partial<Log>): Promise<{ error?: string }> {
  const l = cleanLog(x, Date.now());
  if (!l) return { error: 'Unknown practice.' };
  const r = await changeRecord(db, agent, was => latch(addLog(was, l), steps));
  return 'error' in r ? { error: r.error } : {};
}

// ---------- limits ----------
interface Use { day: string; n: number; usd?: number }
export const TEAM_PART = '_team';
/** Scoring may run this far past the daily limit, so a call already under way still gets its score. */
export const SCORE_ROOM = 10;
const today = (u: Use | undefined, day: string): Use => (u?.day === day ? u : { day, n: 0, usd: 0 });
/** Takes one AI turn from today's allowance. Says why in plain words when there is none left. Any doubt counts as no. */
export async function takeTurn(db: SupabaseClient, agent: string, s: TrainSettings, scoring: boolean): Promise<string | null> {
  const day = etDay();
  const { data, error } = await read(db, USE_KEY, TEAM_PART);
  if (error) return 'Dispatch could not check today’s practice limit. Try again in a minute.';
  const room = scoring ? SCORE_ROOM : 0;
  if ((today(data?.value as Use | undefined, day).usd ?? 0) >= s.teamUsd * (scoring ? 1.1 : 1)) return 'The team has used today’s AI practice budget. It starts fresh at midnight Eastern. Say this, not that and the eApp still work.';
  const r = await change<Use>(db, USE_KEY, agent, was => { const u = today(was, day); return u.n >= s.agentDaily + room ? null : { ...u, n: u.n + 1 }; });
  if ('error' in r) return 'Dispatch could not check today’s practice limit. Try again in a minute.';
  return r.changed ? null : `That’s today’s AI practice limit (${s.agentDaily} replies). It starts fresh at midnight Eastern.`;
}
/** Puts a turn back when the AI never gave an answer, so an outage doesn't use up someone's day. */
export async function giveBack(db: SupabaseClient, agent: string): Promise<void> {
  const day = etDay();
  const r = await change<Use>(db, USE_KEY, agent, was => (was?.day === day && was.n > 0 ? { ...was, n: was.n - 1 } : null));
  if ('error' in r) console.error('training turn back:', r.error);
}
/** Adds what an answer cost to the team's day, before the answer goes back. */
export async function spent(db: SupabaseClient, usd: number): Promise<void> {
  const day = etDay();
  const r = await change<Use>(db, USE_KEY, TEAM_PART, was => { const u = today(was, day); return { ...u, n: u.n + 1, usd: Math.round(((u.usd ?? 0) + usd) * 1e6) / 1e6 }; });
  if ('error' in r) console.error('training spend:', r.error);
}
export async function usedToday(db: SupabaseClient): Promise<{ n: number; usd: number }> {
  const { data } = await read(db, USE_KEY, TEAM_PART);
  const u = today(data?.value as Use | undefined, etDay());
  return { n: u.n, usd: u.usd ?? 0 };
}
