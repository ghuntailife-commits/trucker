// Game film, server side: playing an agent's Meet recording from their own Drive (George, 2026-12-02). The <video>
// on the page can't send a sign-in, so it gets a link that carries a key (made from a server secret, good for 6 hours)
// and /api/meet/video streams the file from Drive in pieces with the agent's Google sign-in. Nothing is copied.
import { createHmac } from 'node:crypto';
import { accessToken } from '../calendar/google';
import type { adminDb } from '../live/server';

const secret = () => process.env.SUPABASE_SECRET_KEY ?? process.env.GOOGLE_CLIENT_SECRET ?? '';
export const videoKey = (agent: string, file: string, exp: number) => createHmac('sha256', secret()).update(`meet-video:${agent}:${file}:${exp}`).digest('hex').slice(0, 32);

/** The link the page plays: /api/meet/video?a=…&f=…&e=…&k=… */
export function videoLink(agent: string, file: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + 6 * 3600;
  return `/api/meet/video?${new URLSearchParams({ a: agent, f: file, e: String(exp), k: videoKey(agent, file, exp) })}`;
}
export function videoOk(agent: string, file: string, exp: number, k: string, now = Date.now()): boolean {
  return !!secret() && /^[\w-]{10,200}$/.test(file) && exp * 1000 > now && k === videoKey(agent, file, exp);
}

// a fresh Google sign-in for each piece of video would be slow: keep one for 45 minutes per agent
const tokens = new Map<string, { t: string; until: number }>();
export async function googleToken(db: ReturnType<typeof adminDb>, agent: string): Promise<string | null> {
  const c = tokens.get(agent);
  if (c && c.until > Date.now()) return c.t;
  const { data } = await db.from('google_tokens').select('refresh_token').eq('agent_id', agent).maybeSingle();
  if (!data?.refresh_token) return null;
  const t = await accessToken(data.refresh_token);
  tokens.set(agent, { t, until: Date.now() + 45 * 60_000 });
  return t;
}
