// One Dispatch number per contact, for good (George, 2026-12-29: Ivan's contacts saw his call from one number and his text
// from another). Which number a contact already knows is read from the stored calls and texts. Pure, tested in
// test/oneNumber.test.ts. Keeping it, and choosing the first one, is src/phone/line.ts.
const d10 = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-10);

export const KNOWN_TYPES = ['call.dialed', 'message.sent', 'message.received'];
export interface KnownRow { type: string; payload: unknown }

/** Our number in one stored event: the one we called or texted from, or the one they texted. */
export function lineOf(r: KnownRow): string {
  const p = (r.payload ?? {}) as { from?: unknown; data?: { object?: { to?: unknown } } };
  const v = r.type === 'message.received' ? p.data?.object?.to : p.from;
  const n = d10(Array.isArray(v) ? v[0] : v);
  return n.length === 10 ? n : '';
}

/** Every number of ours this contact has seen (10 digits each), the latest first. */
export const linesOf = (rows: KnownRow[]): string[] => [...new Set(rows.map(lineOf).filter(Boolean))];

export type Carrier = 'twilio' | 'telnyx';
export type Pools = Record<Carrier, string[]>;
export const other = (c: Carrier): Carrier => (c === 'twilio' ? 'telnyx' : 'twilio');

/** Which carrier has this number now, and how its list writes it. A number moved between carriers keeps working. */
export function owned(pools: Pools, n: string, first: Carrier): { carrier: Carrier; from: string } | null {
  for (const carrier of [first, other(first)]) { const from = pools[carrier].find(x => d10(x) === d10(n)); if (from) return { carrier, from }; }
  return null;
}
