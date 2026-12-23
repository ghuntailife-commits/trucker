// Nightly backups (George, 2026-12-03): every saved list (the kv table: contact library, each agent's contacts and
// results, team settings…) copied once a night into a private Supabase Storage bucket, kept 14 days, so one bad save
// can be undone. Restoring puts back chosen lists only, after saving what is there now.
import { createHash, randomUUID } from 'node:crypto';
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

async function parallel<T,U>(items:T[], work:(item:T,i:number)=>Promise<U>) {
  const result: U[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(5, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      result[i] = await work(items[i],i);
    }
  }));
  return result;
}

// Enumerate lightweight identities before fetching values. A large photo page used to time out.
export async function readAll(db: SupabaseClient, keys?: string[]): Promise<Row[]> {
  const groups = new Map<string,string[]>();
  let count = 0;
  for (let from = 0; ; from += 500) {
    let q = db.from('kv').select('key,part', from ? {} : {count:'exact'}).order('key').order('part').range(from,from+499);
    if (keys) q = q.in('key',keys);
    const r = await q;
    if (r.error || !r.data) throw new Error(r.error?.message ?? 'Missing backup index');
    if (!from) count = r.count ?? -1;
    for (const {key,part} of r.data) {
      const parts = groups.get(key) ?? [];
      parts.push(part);
      groups.set(key,parts);
    }
    if (r.data.length < 500) break;
  }
  if (Array.from(groups.values()).reduce((n,p)=>n+new Set(p).size,0) !== count)
    throw new Error('Backup index changed during scan. Retry.');
  const pages: {key:string; parts:string[]}[] = [];
  for (const [key,parts] of groups) {
    if (!keys && SKIP.test(key)) continue;
    const size = /^dispatch-(hcphoto|mms|agent)/.test(key) ? 12 : 50;
    for (let i=0;i<parts.length;i+=size) pages.push({key,parts:parts.slice(i,i+size)});
  }
  return (await parallel(pages,async ({key,parts})=>{
    const {data,error} = await db.from('kv').select('key,part,owner,value,updated_at').eq('key',key).in('part',parts).order('part');
    if (error || data?.length !== parts.length) throw new Error(error?.message ?? 'Incomplete backup page');
    return data as Row[];
  })).flat();
}

type Piece = { path:string; bytes:number; sha:string };
type Index = {v:2; count:number; pieces:Piece[]};
const digest = (b:Buffer) => createHash('sha256').update(b).digest('hex');
const opts = {contentType:'application/gzip',cacheControl:'0'};
async function download(db: SupabaseClient, path: string) {
  const {data,error} = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error(error?.message ?? 'Backup not found.');
  return Buffer.from(await data.arrayBuffer());
}

export function chunks(rows:Row[], limit=4_000_000) {
  const groups:Row[][]=[];
  let group:Row[]=[], n=0;
  for (const row of rows) {
    const bytes = Buffer.byteLength(JSON.stringify(row))+1;
    if (group.length && n+bytes>limit) {groups.push(group); group=[]; n=0;}
    group.push(row); n+=bytes;
  }
  if(group.length) groups.push(group);
  return groups;
}

async function publish(db:SupabaseClient,name:string,rows:Row[]) {
  const folder = 'parts/'+randomUUID();
  const pieces = await parallel(chunks(rows),async (group,i)=>{
    const body = pack(group);
    const path = folder+'/'+i+'.gz';
    const {error} = await db.storage.from(BUCKET).upload(path,body,opts);
    if(error) throw error;
    const check = await download(db,path);
    if(!check.equals(body) || unpack(check).length!==group.length) throw new Error('Backup verification failed');
    return {path,bytes:body.length,sha:digest(body)};
  });
  const manifest:Index = {v:2,count:rows.length,pieces};
  const index = gzipSync(JSON.stringify(manifest));
  const {error} = await db.storage.from(BUCKET).upload(name,index,{...opts,upsert:true});
  if(error) throw error;
  if(!(await download(db,name)).equals(index)) throw new Error('Backup index verification failed');
  return pieces.reduce((n,p)=>n+p.bytes,index.length);
}

function parseIndex(body:Buffer) {
  const data = JSON.parse(gunzipSync(body).toString('utf8'));
  if(data.v===1 && Array.isArray(data.rows)) return data.rows as Row[];
  if(data.v!==2 || !Array.isArray(data.pieces) || !data.pieces.every((p:Piece)=>/^parts\/[a-f0-9-]{36}\/\d+\.gz$/.test(p.path)))
    throw new Error('Invalid backup index');
  return data as Index;
}

export async function backupNow(db: SupabaseClient, now = Date.now(), also?: (rows: Row[]) => Promise<void>) {
  await ensureBucket(db);
  const rows = await readAll(db);
  if (!rows.length) throw new Error('Empty backup refused');
  const name=fileFor(now);
  const bytes = await publish(db,name,rows);
  if (also) await also(rows);
  // Keep at least 14 successful dates even after an outage. Never purge safety copies.
  const files = (await listBackups(db,false)).sort((a,b)=>b.name.localeCompare(a.name));
  const old = files.slice(KEEP_DAYS).filter(f=>!keepFile(f.name,now));
  for (const f of old) {
    const index=parseIndex(await download(db,f.name));
    const {error}=await db.storage.from(BUCKET).remove([f.name]);
    if(error) throw error;
    if(!Array.isArray(index)) {
      const removed=await db.storage.from(BUCKET).remove(index.pieces.map(p=>p.path));
      if(removed.error) throw removed.error;
    }
  }
  return {file:name,rows:rows.length,bytes,removed:old.length};
}

export async function listBackups(db: SupabaseClient, sizes=true) {
  await ensureBucket(db);
  const { data, error } = await db.storage.from(BUCKET).list('', { limit: 200, sortBy: { column: 'name', order: 'desc' } });
  if (error) throw new Error(error.message);
  return parallel((data ?? []).filter(f => /^kv-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f.name)), async f => {
    let bytes = (f.metadata as {size?:number}|null)?.size ?? 0;
    if(sizes && bytes < 1000000) {
      const index = parseIndex(await download(db,f.name));
      if(!Array.isArray(index)) bytes += index.pieces.reduce((n,p)=>n+p.bytes,0);
    }
    return {name:f.name, at:f.updated_at ?? f.created_at, bytes};
  });
}

export async function readBackup(db: SupabaseClient, name: string): Promise<Row[]> {
  if (!/^(kv-\d{4}-\d{2}-\d{2}|before-restore-\d+)\.json\.gz$/.test(name)) throw new Error('Not a backup file.');
  const index=parseIndex(await download(db,name));
  if(Array.isArray(index)) return index;
  const rows=(await parallel(index.pieces,async p=>{
    const body=await download(db,p.path);
    if(body.length!==p.bytes || digest(body)!==p.sha) throw new Error('Damaged backup part');
    return unpack(body);
  })).flat();
  if(rows.length!==index.count) throw new Error('Incomplete backup');
  return rows;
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
  await publish(db,safety,current);
  const stamp = new Date(now).toISOString();
  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await db.from('kv').upsert(rows.slice(i, i + 50).map(r => ({ ...r, updated_at: stamp })));
    if (error) throw new Error(error.message);
  }
  return { restored: rows.length, safety };
}
