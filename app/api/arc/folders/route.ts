// Linked Drive folders for Spotter (src/arc/folders.ts). Admin only. GET lists; POST { link, from } links and reads
// one; { sync: id } reads it again now; { remove: id } unlinks it and removes its sources.
import { NextResponse, after } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { folderId, listFolders, removeFolder, saveFolder, syncFolder, type ArcFolder } from '../../../../src/arc/folders';

export const maxDuration = 300;

export async function GET(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  if (me.role !== 'admin') return NextResponse.json({ folders: [] });
  const folders = (await listFolders(db)).map(f => ({ ...f, files: undefined, empty: undefined, count: Object.keys(f.files).length,
    failed: Object.values(f.failed ?? {}).map(x => ({ name: x.name, why: x.why, tries: x.tries })) }));
  return NextResponse.json({ folders });
}

export async function POST(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  if (me.role !== 'admin') return NextResponse.json({ error: 'Only George can link folders.' }, { status: 403 });
  try {
    const b = await req.json() as { link?: string; from?: string; sync?: string; remove?: string };
    const all = await listFolders(db);
    if (b.remove) { const f = all.find(x => x.id === b.remove); if (f) await removeFolder(db, f); return NextResponse.json({ ok: true }); }
    if (b.sync) { const f = all.find(x => x.id === b.sync); if (!f) return NextResponse.json({ error: 'Not found.' }, { status: 404 }); after(() => syncFolder(db, f, 240_000, true).then(() => undefined)); return NextResponse.json({ ok: true }); }
    const id = folderId(String(b.link ?? ''));
    if (!id) return NextResponse.json({ error: 'Paste the Google Drive folder link.' }, { status: 400 });
    if (all.some(f => f.id === id)) return NextResponse.json({ error: 'That folder is already linked.' }, { status: 409 });
    const f: ArcFolder = { id, name: 'Reading…', from: String(b.from ?? '').trim().slice(0, 80), owner: me.agentId, at: Date.now(), files: {} };
    await saveFolder(db, f);
    after(() => syncFolder(db, f).then(() => undefined));
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
