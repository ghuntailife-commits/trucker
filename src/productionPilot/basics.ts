// Production pilot (T-030, George only, off by default). Money is whole signed cents and days are plain 'YYYY-MM-DD'
// text, so nothing here can pick up a rounding error or slide a day across a time zone.

/** "$8,000", "-1,200.50", "(1,200.50)" → signed cents. Null when it isn't a plain dollar amount. Blank is null, never zero. */
export function parseCents(v: string): number | null {
  let x = v.trim().replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, ''), sign = 1;
  if (/^\(.*\)$/.test(x)) { sign = -1; x = x.slice(1, -1); }
  if (x.startsWith('-')) { if (sign < 0) return null; sign = -1; x = x.slice(1); }
  x = x.replace(/^\$/, '');
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(x);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  return n <= MAX_CENTS ? (n === 0 ? 0 : sign * n) : null;
}
/** Ten million dollars. Anything larger is a typing slip. */
export const MAX_CENTS = 1_000_000_000;

/** Whole dollars stay short; cents always show both digits. */
export function usd(cents: number | null, plus = false): string {
  if (cents == null) return 'Not entered';
  const a = Math.abs(cents), whole = a % 100 === 0;
  return `${cents < 0 ? '-' : plus && cents > 0 ? '+' : ''}$${(a / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** A Dispatch dollar amount as cents. */
export const toCents = (dollars: number) => Math.round(dollars * 100);

/** A real calendar day, so Feb 30 is refused. */
export function isDay(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
export const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const dayMs = (d: string) => Date.parse(`${d}T12:00:00Z`);
/** Whole days from a to b. */
export const daysBetween = (a: string, b: string) => Math.round((dayMs(b) - dayMs(a)) / 86_400_000);
export const dayPlus = (d: string, n: number) => new Date(dayMs(d) + n * 86_400_000).toISOString().slice(0, 10);
export function dayOf(ms: number, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o });
const mdF = fmt({ month: 'short', day: 'numeric' }), mdyF = fmt({ month: 'short', day: 'numeric', year: 'numeric' }), wdF = fmt({ weekday: 'short' }), myF = fmt({ month: 'long', year: 'numeric' });
export const dayText = (d: string) => mdF.format(dayMs(d));
export const dayTextY = (d: string) => mdyF.format(dayMs(d));
export const weekday = (d: string) => wdF.format(dayMs(d));
export const monthText = (m: string) => myF.format(dayMs(`${m}-15`));

/** A name or a number as it is compared: capitals and extra spaces, also inside it, don't matter. */
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** The same text for the same content, whatever order the keys come back in (Postgres reorders jsonb keys). */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(x => canonical(x === undefined ? null : x)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
/** A short fingerprint. It ties a confirmation to the exact preview; it is not a security check. */
export function mark(v: unknown): string {
  const s = canonical(v); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
