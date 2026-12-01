// GIF search for Live sales comments (George, 2026-11-30), through GIPHY. Needs GIPHY_API_KEY on Vercel (a free key from
// developers.giphy.com). Signed-in agents only; the key never reaches the browser. Without a key it says so, and
// pasting a GIPHY or Tenor link still works.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../src/live/server';

interface GiphyImg { url?: string; width?: string; height?: string }
interface Giphy { id?: string; title?: string; images?: { fixed_width?: GiphyImg; fixed_width_small?: GiphyImg } }

export async function GET(req: Request) {
  const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  const key = (process.env.GIPHY_API_KEY ?? '').trim();
  if (!key) return NextResponse.json({ error: 'nokey' });
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 60);
  const url = q
    ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&limit=24&rating=pg-13&lang=en`
    : `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent('celebrate')}&limit=24&rating=pg-13&lang=en`;
  try {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!r.ok) return NextResponse.json({ error: `GIPHY answered ${r.status}` }, { status: 502 });
    const j = await r.json() as { data?: Giphy[] };
    const gifs = (j.data ?? []).flatMap(g => {
      const full = g.images?.fixed_width, small = g.images?.fixed_width_small ?? full;
      return g.id && full?.url && small?.url ? [{ id: g.id, title: (g.title ?? '').slice(0, 80), url: full.url, preview: small.url, w: Number(full.width) || 200, h: Number(full.height) || 150 }] : [];
    });
    return NextResponse.json({ gifs });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 502 }); }
}
