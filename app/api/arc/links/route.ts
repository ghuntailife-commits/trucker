// "Add from links" for Spotter (src/arc/links.ts). Admin only. GET lists what came from links; POST { items } reads
// as many as fit in about 4 minutes and returns the rest to send again; POST { remove: id } removes one.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { addLinks } from '../../../../src/arc/linksServer';
import type { LinkItem } from '../../../../src/arc/links';

export const maxDuration = 300;

async function admin(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { db, err: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin') return { db, err: NextResponse.json({ error: 'Only George can add links.' }, { status: 403 }) };
  return { db, me };
}

export async function GET(req: Request) {
  const a = await admin(req);
  if (a.err) return a.err;
  const out: { id: string; title: string; kind?: string; url?: string; chars: number; at: number }[] = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await a.db.from('kv').select('value').eq('key', ARC_KEY).like('part', 'w:%').range(from, from + 199);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    for (const r of data ?? []) { const v = r.value as { id: string; title: string; kind?: string; url?: string; text?: string; at: number }; out.push({ id: v.id, title: v.title, kind: v.kind, url: v.url, chars: v.text?.length ?? 0, at: v.at }); }
    if (!data || data.length < 200) break;
  }
  return NextResponse.json({ links: out.sort((x, y) => x.title.localeCompare(y.title)) });
}

export async function POST(req: Request) {
  const a = await admin(req);
  if (a.err || !a.me) return a.err;
  try {
    const b = await req.json() as { items?: LinkItem[]; remove?: string };
    if (b.remove) { await a.db.from('kv').delete().eq('key', ARC_KEY).eq('part', `w:${b.remove}`); return NextResponse.json({ ok: true }); }
    const items = (b.items ?? []).filter(i => /^https?:\/\//.test(String(i.url ?? ''))).slice(0, 300)
      .map(i => ({ url: String(i.url), title: String(i.title || i.url).trim().slice(0, 160), from: i.from ? String(i.from).slice(0, 80) : undefined }));
    if (!items.length) return NextResponse.json({ error: 'No links to read.' }, { status: 400 });
    return NextResponse.json(await addLinks(a.db, items, a.me.agentId));
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
