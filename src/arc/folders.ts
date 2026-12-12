// Linked Drive folders (George, 2026-12-12): a folder that keeps growing (for example the Simon Arias knowledge base
// of transcripts and notes) is read into Spotter and kept in step once a day: new and changed Google Docs and text
// files come in, deleted ones go. Each file is part 'f:<fileId>' of Spotter's sources, credited to whoever it's from.
import { adminDb } from '../live/server';
import { googleToken } from '../coach/filmServer';
import { ARC_KEY } from './kb';

type Db = ReturnType<typeof adminDb>;
export const FOLDER_KEY = 'dispatch-arc-folders';
export interface ArcFolder {
  id: string; name: string; from: string; owner: string; at: number;
  files: Record<string, string>;          // fileId -> modifiedTime already read
  syncedAt?: number; error?: string; pending?: number;
}
const DOC = 'application/vnd.google-apps.document', FOLDER = 'application/vnd.google-apps.folder';
const TEXT = /^text\/(plain|markdown|x-markdown)$/;

export function folderId(link: string): string | null {
  const s = link.trim();
  const m = s.match(/\/folders\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/) ?? s.match(/^([\w-]{20,})$/);
  return m ? m[1] : null;
}
/** A file's name as a readable source title: no extension, no YouTube id in brackets. */
export function fileTitle(name: string): string {
  return name.replace(/\.(txt|md|markdown)$/i, '').replace(/\s*\[[\w-]{6,}\]\s*$/, '').trim();
}

type DFile = { id: string; name: string; mimeType: string; modifiedTime: string };
async function drive<T>(token: string, path: string): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Drive said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<T>;
}
/** Every Google Doc and text file under the folder, subfolders included. */
async function listAll(token: string, root: string): Promise<DFile[]> {
  const out: DFile[] = [], todo = [root], seen = new Set<string>();
  while (todo.length && seen.size < 200) {
    const f = todo.shift()!; if (seen.has(f)) continue; seen.add(f);
    let page: string | undefined;
    do {
      const q = encodeURIComponent(`'${f}' in parents and trashed = false`);
      const r = await drive<{ files?: DFile[]; nextPageToken?: string }>(token, `files?q=${q}&fields=nextPageToken,files(id,name,mimeType,modifiedTime)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? `&pageToken=${page}` : ''}`);
      for (const x of r.files ?? []) { if (x.mimeType === FOLDER) todo.push(x.id); else if (x.mimeType === DOC || TEXT.test(x.mimeType)) out.push(x); }
      page = r.nextPageToken;
    } while (page);
  }
  return out;
}
async function readText(token: string, f: DFile): Promise<string> {
  const r = await fetch(f.mimeType === DOC
    ? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=text/plain`
    : `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`could not read ${f.name} (${r.status})`);
  return (await r.text()).replace(/\r/g, '').replace(/^﻿/, '').trim();
}

export async function saveFolder(db: Db, f: ArcFolder) {
  const { error } = await db.from('kv').upsert({ key: FOLDER_KEY, part: f.id, owner: 'shared', value: f, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
}
export async function listFolders(db: Db): Promise<ArcFolder[]> {
  const { data } = await db.from('kv').select('value').eq('key', FOLDER_KEY).limit(100);
  return (data ?? []).map(r => r.value as ArcFolder).sort((a, b) => a.at - b.at);
}
async function bumpArc(db: Db) {
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
}

/** Brings one folder up to date within the time given; what's left is picked up next time (pending says how many). */
export async function syncFolder(db: Db, f: ArcFolder, ms = 240_000): Promise<ArcFolder> {
  const start = Date.now();
  try {
    const token = await googleToken(db, f.owner);
    if (!token) throw new Error('Google is not connected for the account that linked this folder.');
    const meta = await drive<{ name?: string }>(token, `files/${f.id}?fields=name&supportsAllDrives=true`);
    const all = await listAll(token, f.id);
    const files = { ...f.files };
    let changed = 0, pending = 0;
    for (const x of all) {
      if (files[x.id] === x.modifiedTime) continue;
      if (Date.now() - start > ms) { pending++; continue; }
      const text = await readText(token, x).catch(() => '');
      if (text.length < 40) { files[x.id] = x.modifiedTime; continue; }
      const title = `${f.from ? `${f.from}: ` : ''}${fileTitle(x.name)}`;
      const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: `f:${x.id}`, owner: 'shared',
        value: { id: x.id, title, from: f.from, text: text.slice(0, 400_000), at: Date.parse(x.modifiedTime) || Date.now(), folder: f.id }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      files[x.id] = x.modifiedTime; changed++;
    }
    const live = new Set(all.map(x => x.id));
    const gone = Object.keys(files).filter(id => !live.has(id));
    if (gone.length) { await db.from('kv').delete().eq('key', ARC_KEY).in('part', gone.map(id => `f:${id}`)); for (const id of gone) delete files[id]; changed++; }
    if (changed) await bumpArc(db);
    const next: ArcFolder = { ...f, name: meta.name ?? f.name, files, syncedAt: Date.now(), pending, error: undefined };
    await saveFolder(db, next);
    return next;
  } catch (e) {
    const next = { ...f, error: (e as Error).message.slice(0, 300), syncedAt: Date.now() };
    await saveFolder(db, next).catch(() => {});
    return next;
  }
}

/** Removes a linked folder and every source that came from it. */
export async function removeFolder(db: Db, f: ArcFolder) {
  const ids = Object.keys(f.files);
  for (let i = 0; i < ids.length; i += 100) await db.from('kv').delete().eq('key', ARC_KEY).in('part', ids.slice(i, i + 100).map(id => `f:${id}`));
  await db.from('kv').delete().eq('key', FOLDER_KEY).eq('part', f.id);
  await bumpArc(db);
}
