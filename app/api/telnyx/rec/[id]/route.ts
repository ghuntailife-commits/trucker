// Plays a Telnyx call recording from the link on the contact. The link carries a key, so it can't be guessed; Telnyx's
// own download links expire, so a fresh one is asked for each time (George, 2026-11-28).
import { recKey, telnyxEnv } from '../../../../../src/telnyx/telnyx';
import { telnyxApi } from '../../../../../src/telnyx/server';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const env = telnyxEnv();
  const k = new URL(req.url).searchParams.get('k');
  if (!env || !/^[\w-]{8,80}$/.test(id) || k !== recKey(env.apiKey, id)) return new Response('Not found', { status: 404 });
  try {
    const { data } = await telnyxApi<{ data: { download_urls?: { mp3?: string; wav?: string } }[] }>(`/recordings?filter[call_leg_id]=${encodeURIComponent(id)}`);
    const url = data?.[0]?.download_urls?.mp3 ?? data?.[0]?.download_urls?.wav;
    if (!url) return new Response('Recording not available yet', { status: 404 });
    const r = await fetch(url);
    if (!r.ok || !r.body) return new Response('Recording not available yet', { status: 502 });
    return new Response(r.body, { headers: { 'Content-Type': url.includes('.wav') ? 'audio/wav' : 'audio/mpeg', 'Cache-Control': 'private, max-age=3600' } });
  } catch { return new Response('Recording not available yet', { status: 502 }); }
}
