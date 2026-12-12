// Training videos into Spotter (George, 2026-12-12). GET lists them (admin). POST { link, title, from } starts one;
// { retry: id } runs a failed one again; { remove: id } deletes it and its two sources.
import { NextResponse, after } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { publicUrl } from '../../../../src/twilio/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { VIDEO_KEY, driveId, type ArcVideo } from '../../../../src/arc/videos';
import { listVideos, loadVideo, saveVideo, startVideo } from '../../../../src/arc/videoServer';

export const maxDuration = 300;

async function admin(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { db, err: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin') return { db, err: NextResponse.json({ error: 'Only George can add training videos.' }, { status: 403 }) };
  return { db, me };
}

export async function GET(req: Request) {
  const a = await admin(req);
  if (a.err) return a.err;
  try { return NextResponse.json({ videos: await listVideos(a.db) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  const a = await admin(req);
  if (a.err || !a.me) return a.err;
  const { db, me } = a;
  try {
    const b = await req.json() as { link?: string; title?: string; from?: string; retry?: string; remove?: string };
    const base = publicUrl(req).base;
    if (b.remove) {
      await db.from('kv').delete().eq('key', VIDEO_KEY).eq('part', b.remove);
      await db.from('kv').delete().eq('key', ARC_KEY).in('part', [`u:${b.remove}`, `u:${b.remove}-t`]);
      return NextResponse.json({ ok: true });
    }
    if (b.retry) {
      const v = await loadVideo(db, b.retry);
      if (!v) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
      await saveVideo(db, { ...v, status: 'queued', error: undefined });
      after(() => startVideo(base, v.id, me.agentId));
      return NextResponse.json({ ok: true });
    }
    const fileId = driveId(String(b.link ?? ''));
    const title = String(b.title ?? '').trim().slice(0, 160), from = String(b.from ?? '').trim().slice(0, 80);
    if (!fileId) return NextResponse.json({ error: 'Paste the Google Drive link to the video.' }, { status: 400 });
    if (!title) return NextResponse.json({ error: 'Give the workshop a name.' }, { status: 400 });
    const have = (await listVideos(db)).find(v => v.fileId === fileId && v.status !== 'failed');
    if (have) return NextResponse.json({ error: `That video is already in Spotter as "${have.title}".` }, { status: 409 });
    const v: ArcVideo = { id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, fileId, title, from, status: 'queued', at: Date.now(), by: me.agentId };
    await saveVideo(db, v);
    after(() => startVideo(base, v.id, me.agentId));
    return NextResponse.json({ ok: true, video: v });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
