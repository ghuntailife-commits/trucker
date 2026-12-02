// Plays an agent's Google Meet recording from their own Drive, a piece at a time, so the page can jump to a moment
// (Game film, George 2026-12-02). The link carries a key that runs out after 6 hours; see src/coach/filmServer.ts.
import { adminDb } from '../../../../src/live/server';
import { googleToken, videoOk } from '../../../../src/coach/filmServer';

export const maxDuration = 60;
const PIECE = 4 * 1024 * 1024;   // Vercel answers are capped near 4.5 MB: the player asks for the next piece itself

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const agent = u.get('a') ?? '', file = u.get('f') ?? '', exp = Number(u.get('e')), k = u.get('k') ?? '';
  if (!videoOk(agent, file, exp, k)) return new Response('Not found', { status: 404 });
  try {
    const token = await googleToken(adminDb(), agent);
    if (!token) return new Response('Google is not connected', { status: 404 });
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') ?? '');
    const from = m ? Number(m[1]) : 0;
    const to = m && m[2] ? Math.min(Number(m[2]), from + PIECE - 1) : from + PIECE - 1;
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file)}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}`, Range: `bytes=${from}-${to}` } });
    if (!r.ok || !r.body) return new Response('Recording not available', { status: r.status === 404 ? 404 : 502 });
    const h = new Headers({ 'Content-Type': r.headers.get('content-type') ?? 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' });
    for (const x of ['content-range', 'content-length']) { const v = r.headers.get(x); if (v) h.set(x, v); }
    return new Response(r.body, { status: r.status === 206 ? 206 : 200, headers: h });
  } catch { return new Response('Recording not available', { status: 502 }); }
}
