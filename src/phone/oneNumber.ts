// The Dispatch numbers a contact already knows (George, 2026-12-29), read from the stored calls and texts. Pure, tested in
// test/oneNumber.test.ts. Keeping one for good, and choosing the first, is src/phone/line.ts.
const d10 = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-10);

export type Carrier = 'twilio' | 'telnyx';
export const KNOWN_TYPES = ['call.dialed', 'message.sent', 'message.received'];
export interface KnownRow { type: string; payload: unknown }
/** One of our numbers as a contact saw it (10 digits), and the phone company it was on then. 'quo' was never Dispatch's. */
export interface Seen { n: string; on: Carrier | 'quo' }

/** Our number in one stored event: the one we called or texted from, or the one they texted. */
function lineOf(r: KnownRow): string {
  const p = (r.payload ?? {}) as { from?: unknown; data?: { object?: { to?: unknown } } };
  const v = r.type === 'message.received' ? p.data?.object?.to : p.from;
  const n = d10(Array.isArray(v) ? v[0] : v);
  return n.length === 10 ? n : '';
}
/** Quo's own webhook is stored whole. Anything not clearly Quo's counts as Dispatch's; Telnyx events always say so. */
function onOf(r: KnownRow): Seen['on'] {
  const p = (r.payload ?? {}) as { source?: unknown; carrier?: unknown; apiVersion?: unknown; object?: unknown; data?: { resource?: unknown; context?: unknown; object?: { object?: unknown; phoneNumberId?: unknown; conversationId?: unknown } } };
  if (p.carrier === 'telnyx') return 'telnyx';
  const o = p.data?.object;
  return p.source !== 'twilio' && (p.apiVersion || p.object === 'event' || p.data?.resource || p.data?.context || o?.object || o?.phoneNumberId || o?.conversationId) ? 'quo' : 'twilio';
}
/** Every number of ours this contact has seen, in the order given (the latest first). */
export function seenIn(rows: KnownRow[]): Seen[] {
  const out = new Map<string, Seen>();
  for (const r of rows) { const n = lineOf(r), on = onOf(r); if (n && !out.has(`${n}${on}`)) out.set(`${n}${on}`, { n, on }); }
  return [...out.values()];
}
