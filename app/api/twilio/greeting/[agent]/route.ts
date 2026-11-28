// An agent's recorded voicemail greeting, for Twilio to play to a caller (George, 2026-11-28). The link carries a
// key, so it can't be guessed.
import { adminDb } from '../../../../../src/live/server';
import { readGreeting } from '../../../../../src/twilio/server';
import { greetingKey } from '../../../../../src/twilio/greeting';
import { twilioEnv } from '../../../../../src/twilio/twilio';

export async function GET(req: Request, ctx: { params: Promise<{ agent: string }> }) {
  const { agent } = await ctx.params;
  const env = twilioEnv();
  const u = new URL(req.url);
  const v = Number(u.searchParams.get('v') ?? 0) || 0;
  if (!env || !/^[\w-]{1,40}$/.test(agent) || u.searchParams.get('k') !== greetingKey(env.apiSecret, agent, v)) return new Response('Not found', { status: 404 });
  const g = await readGreeting(adminDb(), agent);
  if (!g?.wav || g.kind !== 'recorded') return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(g.wav, 'base64'), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'public, max-age=3600' } });
}
