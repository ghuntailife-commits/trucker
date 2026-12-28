// Who may use the Production pilot (T-030): George, on his own admin sign-in, and only while the server switch is on.
// Checked on the server for every read and every write, before any pilot data or sale is touched.

/** George's own agent id. Being an admin is not enough, and neither is being this agent without the admin role. */
export const PILOT_AGENT = 'george';
/** The server switch. Missing, empty or anything but exactly "on" means off. */
export const pilotOn = (env: Record<string, string | undefined> = { PRODUCTION_PILOT: process.env.PRODUCTION_PILOT }) => env.PRODUCTION_PILOT === 'on';

export type Gate = { ok: true } | { ok: false; status: 401 | 403 };
/**
 * `viewing` is the agent whose Dispatch is on the screen. Under View as it isn't George's, so the request is refused
 * even though the person signed in is.
 */
export function mayUsePilot(me: { agentId: string; role: string } | { error: string }, viewing: string | null): Gate {
  if ('error' in me) return { ok: false, status: 401 };
  return me.agentId === PILOT_AGENT && me.role === 'admin' && viewing === PILOT_AGENT ? { ok: true } : { ok: false, status: 403 };
}
