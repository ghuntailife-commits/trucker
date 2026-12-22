// Linked Drive folders (George, 2026-12-12): a folder that keeps growing (for example the Simon Arias knowledge base
// of transcripts and notes) is read into Spotter and kept in step once a day: new and changed Google Docs and text
// files come in, deleted ones go. Each file is part 'f:<fileId>' of Spotter's sources, credited to whoever it's from.
// 2026-12-22 (George's READING ICM folder): PDFs, Word, PowerPoint and Excel files are read too. A PDF that is mostly
// screenshots (a how-to-read-this-report guide) is read by Claude, page by page, so what the pictures show is kept.
import { adminDb } from '../live/server';
import { googleToken } from '../coach/filmServer';
import { ARC_KEY } from './kb';

type Db = ReturnType<typeof adminDb>;
export const FOLDER_KEY = 'dispatch-arc-folders';
export interface ArcFolder {
  id: string; name: string; from: string; owner: string; at: number;
  files: Record<string, string>;          // fileId -> modifiedTime already read
  syncedAt?: number; error?: string; pending?: number;
  empty?: Record<string, string>;         // fileId -> modifiedTime read fine but with no usable text (skipped until it changes)
  failed?: Record<string, FolderFail>;    // files whose read went wrong: tried again on every run (3 times), and on Check now
}
export interface FolderFail { name: string; why: string; tries: number; mt: string; at: number }
export const MAX_TRIES = 3;
/** What a run should do with one file: skip it (read already, empty, or failed too often) or read it. */
export function folderStep(f: Pick<ArcFolder, 'files' | 'empty' | 'failed'>, x: { id: string; modifiedTime: string }, manual = false): 'skip' | 'read' {
  if (f.files[x.id] === x.modifiedTime || f.empty?.[x.id] === x.modifiedTime) return 'skip';
  const bad = f.failed?.[x.id];
  if (bad && bad.mt === x.modifiedTime && bad.tries >= MAX_TRIES && !manual) return 'skip';
  return 'read';
}
const DOC = 'application/vnd.google-apps.document', FOLDER = 'application/vnd.google-apps.folder';
const TEXT = /^text\/(plain|markdown|x-markdown)$/;
const PDF = 'application/pdf';
/** Files read from their bytes (src/arc/resource.ts resourceText), with the extension Drive's name may be missing. */
const BINARY: Record<string, string> = {
  [PDF]: '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/msword': '.doc',
};
/** Whether a folder file is one Spotter reads. */
export const readable = (mimeType: string) => mimeType === DOC || TEXT.test(mimeType) || mimeType in BINARY;
/** A PDF's own text is too thin to stand for it (mostly screenshots or slides): under ~500 letters a page. */
export function thinPdf(text: string): boolean {
  const pages = text.split(/\n*Page \d+:\s*/).filter(p => p.trim());
  const letters = text.replace(/Page \d+:/g, '').replace(/[^A-Za-z]/g, '').length;
  return !pages.length || letters / pages.length < 500;
}
export const SCREENSHOT_PROMPT = 'This is a training guide. Many pages are screenshots of software screens or reports. Go page by page, starting each page with "Page N:". Write out every sentence of the guide\'s own text. For each screenshot, name the screen or report, list each field, column, button and section it shows with what it means (use the guide\'s callouts, arrows, highlights and formulas), and say how to get there. Example people\'s names and amounts are only samples: mention them only to show how a number is worked out. Keep tables as simple rows separated by " | ". Write nothing else.';

export function folderId(link: string): string | null {
  const s = link.trim();
  const m = s.match(/\/folders\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/) ?? s.match(/^([\w-]{20,})$/);
  return m ? m[1] : null;
}
/** A file's name as a readable source title: no extension, no YouTube id in brackets. */
export function fileTitle(name: string): string {
  return name.replace(/\.(txt|md|markdown|pdf|docx?|pptx|xlsx)$/i, '').replace(/\s*\[[\w-]{6,}\]\s*$/, '').trim();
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
      for (const x of r.files ?? []) { if (x.mimeType === FOLDER) todo.push(x.id); else if (readable(x.mimeType)) out.push(x); }
      page = r.nextPageToken;
    } while (page);
  }
  return out;
}
async function readText(token: string, f: DFile, agent?: string): Promise<string> {
  if (f.mimeType in BINARY) {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`could not read ${f.name} (${r.status})`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > 30 * 1024 * 1024) throw new Error(`${f.name} is over 30 MB`);
    const ext = BINARY[f.mimeType], name = f.name.toLowerCase().endsWith(ext) ? f.name : `${f.name}${ext}`;
    if (f.mimeType === PDF) {
      const { pdfText, scannedPdfText } = await import('./linksServer');
      const own = await pdfText(bytes.slice()).catch(() => ''); // a copy: the PDF reader empties the buffer it is given
      if (!thinPdf(own)) return own;
      let err = '';
      const read = await scannedPdfText(bytes, agent, SCREENSHOT_PROMPT).catch(e => { err = (e as Error).message; return ''; });
      if (read.length > own.length / 2) return read;
      // the screenshots are the guide: a thin text layer alone is not worth keeping, so try again next run
      throw new Error(`Claude could not read the pages${err ? ` (${err.slice(0, 160)})` : ' (no answer)'}`);
    }
    const { resourceText, tidy } = await import('./resource');
    const got = await resourceText(name, bytes, agent);
    return 'why' in got ? '' : tidy(got.text);
  }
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
export async function syncFolder(db: Db, f: ArcFolder, ms = 240_000, manual = false): Promise<ArcFolder> {
  const start = Date.now();
  try {
    const token = await googleToken(db, f.owner);
    if (!token) throw new Error('Google is not connected for the account that linked this folder.');
    const meta = await drive<{ name?: string }>(token, `files/${f.id}?fields=name&supportsAllDrives=true`);
    const all = await listAll(token, f.id);
    const files = { ...f.files }, empty = { ...f.empty }, failed = { ...f.failed };
    // a file marked read whose source is missing (an older run that swallowed an error) is read again
    const { data: stored } = await db.from('kv').select('part').eq('key', ARC_KEY).like('part', 'f:%').eq('value->>folder', f.id).limit(5000);
    if (stored) { const have = new Set(stored.map(r => r.part.slice(2))); for (const id of Object.keys(files)) if (!have.has(id)) delete files[id]; }
    let changed = 0, pending = 0;
    const todo = all.filter(x => folderStep({ files, empty, failed }, x, manual) === 'read');
    const one = async (x: DFile) => {
      // a PDF Claude has to read can take two minutes: don't start one late in the run
      if (Date.now() - start > (x.mimeType === PDF ? ms - 150_000 : ms)) { pending++; return; }
      let text: string;
      try { text = await readText(token, x, f.owner); } catch (e) {
        const prev = failed[x.id]?.mt === x.modifiedTime ? failed[x.id].tries : 0;
        failed[x.id] = { name: x.name, why: (e as Error).message.slice(0, 200), tries: prev + 1, mt: x.modifiedTime, at: Date.now() };
        console.error('arc folders: read failed', x.name, failed[x.id].why);
        return;
      }
      delete failed[x.id];
      if (text.length < 40) { empty[x.id] = x.modifiedTime; return; }
      const title = `${f.from ? `${f.from}: ` : ''}${fileTitle(x.name)}`;
      const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: `f:${x.id}`, owner: 'shared',
        value: { id: x.id, title, from: f.from, text: text.slice(0, 400_000), at: Date.parse(x.modifiedTime) || Date.now(), folder: f.id }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      files[x.id] = x.modifiedTime; delete empty[x.id]; changed++;
    };
    // three at a time, so a folder of PDFs Claude reads fits in a run or two
    const queue = [...todo];
    await Promise.all([0, 1, 2].map(async () => { for (let x = queue.shift(); x; x = queue.shift()) await one(x); }));
    const live = new Set(all.map(x => x.id));
    for (const id of Object.keys(empty)) if (!live.has(id)) delete empty[id];
    for (const id of Object.keys(failed)) if (!live.has(id)) delete failed[id];
    const gone = Object.keys(files).filter(id => !live.has(id));
    if (gone.length) { await db.from('kv').delete().eq('key', ARC_KEY).in('part', gone.map(id => `f:${id}`)); for (const id of gone) delete files[id]; changed++; }
    if (changed) await bumpArc(db);
    const next: ArcFolder = { ...f, name: meta.name ?? f.name, files, empty, failed, syncedAt: Date.now(), pending, error: undefined };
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
