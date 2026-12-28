// The browser's only way to the pilot (T-030): one private route, with George's own sign-in on every request. No direct
// database access, nothing kept in this browser, and nothing asked for unless this build has the pilot switched on.
import { db } from '../live/supabase';

/** Off unless the build says so. The server has its own switch, and both have to be on. */
export const PILOT_BUILD = process.env.NEXT_PUBLIC_PRODUCTION_PILOT === 'on';

export interface Answer { status: number; body: Record<string, unknown> }
export type Send = (method: 'GET' | 'POST', viewing: string, body?: unknown, signal?: AbortSignal) => Promise<Answer>;

export const pilotSend: Send = async (method, viewing, body, signal) => {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/production-pilot', { method, signal, cache: 'no-store', credentials: 'omit',
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'X-Dispatch-Viewing': viewing, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
