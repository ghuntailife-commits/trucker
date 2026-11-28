// A picture sent in a Dispatch text (George, 2026-11-28). Twilio fetches it from here when it sends the text; the
// link carries a key, so it can't be guessed.
import { adminDb } from '../../../../../src/live/server';
import { twilioEnv } from '../../../../../src/twilio/twilio';
import { MMS_KEY, pictureKey, type Picture } from '../../../../../src/twilio/mms';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const env = twilioEnv();
  const k = new URL(req.url).searchParams.get('k');
  if (!env || !/^[0-9a-f]{24}$/.test(id) || k !== pictureKey(env.apiSecret, id)) return new Response('Not found', { status: 404 });
  const { data } = await adminDb().from('kv').select('value').eq('key', MMS_KEY).eq('part', id).maybeSingle();
  const p = data?.value as Picture | undefined;
  if (!p?.b64) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(p.b64, 'base64'), { headers: { 'Content-Type': p.type, 'Cache-Control': 'public, max-age=86400' } });
}
