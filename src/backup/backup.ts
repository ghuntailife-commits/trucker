// Nightly backups (George, 2026-12-03): every saved list (the kv table: contact library, each agent's contacts and
// results, team settings…) copied once a night into a private Supabase Storage bucket, kept 14 days, so one bad save
// can be undone. Restoring puts back chosen lists only, after saving what is there now.
import { gzipSync, gunzipSync } from 'node:zlib';
import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'dispatch-backups';
export const KEEP_DAYS = 14;
/** Rows that change every minute and mean nothing a day later. */
const SKIP = /^dispatch-(status-ping|team-board|status-cal)$/;
export type Row = { key: string; part: string; owner: string | null; value: unknown; updated_at: string };

export const dayOf = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
export const fileFor = (ms: number) => `kv-${dayOf(ms)}.json.gz`;
export const keepFile = (name: string, now: number) => { const m = /^kv-(\d{4}-\d{2}-\d{2})\.json\.gz$/.exec(name); return !m || m[1] >= dayOf(now - KEEP_DAYS * 86_400_000); };

export const pack = (rows: Row[]) => gzipSync(Buffer.from(JSON.stringify({ v: 1, rows })));
export const unpack = (b: Buffer | Uint8Array): Row[] => (JSON.parse(gunzipSync(b).toString('utf8')) as { rows: Row[] }).rows;


async function ensureBucket(db: SupabaseClient) {
  const { data } = await db.storage.getBucket(BUCKET);
  if (!data) { const { error } = await db.storage.createBucket(BUCKET, { public: false }); if (error && !/exists/i.test(error.message)) throw new Error(error.message); }
}

/** Reads every kv row, a page at a time. */
export async function readAll(db: SupabaseClient, keys?: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 500) {
    let q = db.from('kv').select('key,part,owner,value,updated_at').order('key').order('part').range(from, from + 499);
    if (keys) q = q.in('key', keys);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...(data as Row[]));
    if (!data || data.length < 500) break;
  }
  return keys ? out : out.filter(r => !SKIP.test(r.key));
}

/** `also`: more nightly work on the rows this already read. */
export async function backupNow(db: SupabaseClient, now = Date.now(), also?: (rows: Row[]) => Promise<void>) {
  await ensureBucket(db);
  const rows = await readAll(db);
  const body = pack(rows);
  const name = fileFor(now);
  const { error } = await db.storage.from(BUCKET).upload(name, body, { contentType: 'application/gzip', upsert: true });
  if (error) throw new Error(error.message);
  const { data: list } = await db.storage.from(BUCKET).list('', { limit: 200 });
  const old = (list ?? []).map(f => f.name).filter(f => !keepFile(f, now));
  if (old.length) await db.storage.from(BUCKET).remove(old);
  await also?.(rows);
  return { file: name, rows: rows.length, bytes: body.length, removed: old.length };
}

export async function listBackups(db: SupabaseClient) {
  await ensureBucket(db);
  const { data, error } = await db.storage.from(BUCKET).list('', { limit: 200, sortBy: { column: 'name', order: 'desc' } });
  if (error) throw new Error(error.message);
  return (data ?? []).filter(f => /^kv-/.test(f.name)).map(f => ({ name: f.name, at: f.updated_at ?? f.created_at, bytes: (f.metadata as { size?: number } | null)?.size ?? 0 }));
}

export async function readBackup(db: SupabaseClient, name: string): Promise<Row[]> {
  if (!/^(kv-\d{4}-\d{2}-\d{2}|before-restore-\d+)\.json\.gz$/.test(name)) throw new Error('Not a backup file.');
  const { data, error } = await db.storage.from(BUCKET).download(name);
  if (error || !data) throw new Error(error?.message ?? 'Backup not found.');
  return unpack(Buffer.from(await data.arrayBuffer()));
}

/** What a backup holds, one line per list. */
export function summarize(rows: Row[]) {
  const m = new Map<string, { key: string; parts: number; bytes: number; updated: string; contacts: number }>();
  for (const r of rows) {
    const o = m.get(r.key) ?? { key: r.key, parts: 0, bytes: 0, updated: '', contacts: 0 };
    o.parts++; o.bytes += JSON.stringify(r.value ?? null).length; if (r.updated_at > o.updated) o.updated = r.updated_at;
    const cs = (r.value as { contacts?: unknown[] } | null)?.contacts; if (Array.isArray(cs)) o.contacts += cs.length;
    m.set(r.key, o);
  }
  return [...m.values()];
}

/** Puts chosen lists back as they were in the backup. What is there now is saved first (before-restore-<time>). */
export async function restore(db: SupabaseClient, name: string, keys: string[], now = Date.now()) {
  const rows = (await readBackup(db, name)).filter(r => keys.includes(r.key));
  if (!rows.length) throw new Error('Nothing in that backup for what you picked.');
  const current = await readAll(db, keys);
  const safety = `before-restore-${now}.json.gz`;
  const { error: se } = await db.storage.from(BUCKET).upload(safety, pack(current), { contentType: 'application/gzip', upsert: true });
  if (se) throw new Error(`Couldn't save a copy of what's there now, so nothing was restored: ${se.message}`);
  const stamp = new Date(now).toISOString();
  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await db.from('kv').upsert(rows.slice(i, i + 50).map(r => ({ ...r, updated_at: stamp })));
    if (error) throw new Error(error.message);
  }
  return { restored: rows.length, safety };
}
