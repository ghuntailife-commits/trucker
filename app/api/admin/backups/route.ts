// Backups for the admin (George, 2026-12-03): list them, see what one holds, back up now, restore chosen lists.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { backupNow, listBackups, readBackup, restore, summarize } from '../../../../src/backup/backup';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function admin(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { res: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin') return { res: NextResponse.json({ error: 'Only the admin can use backups.' }, { status: 403 }) };
  return { db };
}

export async function GET(req: Request) {
  const a = await admin(req); if (a.res) return a.res;
  try {
    const file = new URL(req.url).searchParams.get('file');
    if (file) return NextResponse.json({ lists: summarize(await readBackup(a.db, file)) });
    return NextResponse.json({ backups: await listBackups(a.db) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  const a = await admin(req); if (a.res) return a.res;
  try {
    const b = await req.json() as { action: 'backup' } | { action: 'restore'; file: string; keys: string[] };
    if (b.action === 'backup') return NextResponse.json(await backupNow(a.db));
    if (b.action === 'restore' && Array.isArray(b.keys) && b.keys.length) return NextResponse.json(await restore(a.db, b.file, b.keys));
    return NextResponse.json({ error: 'Pick what to restore.' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
