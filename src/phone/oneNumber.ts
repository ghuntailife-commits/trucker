// One Dispatch number per contact (George, 2026-12-29: Ivan's contacts saw his call from one number and his text from
// another). The numbers a contact already knows us by come from the stored calls and texts, newest first; calls and texts
// both stay on them. Pure, tested in test/oneNumber.test.ts. The reading part is knownNumbers in src/twilio/server.ts.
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

/** The latest known number that is in this pool, as the pool writes it. */
export function knownIn(pool: string[], lines: string[]): string | null {
  for (const l of lines) { const hit = pool.find(n => d10(n) === l); if (hit) return hit; }
  return null;
}

export type Carrier = 'twilio' | 'telnyx';
/** Which carrier and number a text goes out on: the latest number they know that can text, whichever carrier owns it.
 *  Null = they don't know any of our numbers that can text, so the usual local match picks one. */
export async function textRoute(lines: string[], pools: Record<Carrier, string[]>, main: Carrier, canText: (c: Carrier, n: string) => Promise<boolean>): Promise<{ carrier: Carrier; from: string } | null> {
  for (const l of lines) for (const c of (main === 'twilio' ? ['twilio', 'telnyx'] : ['telnyx', 'twilio']) as Carrier[]) {
    const from = knownIn(pools[c], [l]);
    if (from && (c === main || await canText(c, from))) return { carrier: c, from };
  }
  return null;
}
