// Meaning-based search for Spotter (George, 2026-12-14): each passage gets a "meaning fingerprint" from Voyage AI
// (an embedding), so "my sugar" finds "diabetes mellitus" and "water pills" finds "diuretics" with no shared words.
// Fingerprints are kept in kv 'dispatch-arc-vec', one part per source (by its title), squeezed to one byte a number.
// The search mixes word matches and meaning matches (reciprocal rank fusion). Pure parts here.

export const VEC_KEY = 'dispatch-arc-vec';
export const VEC_MODEL = 'voyage-3.5-lite';
export const VEC_DIM = 512;
export interface DocVecs { title: string; sig: string; v: string[] }   // v: one base64 int8 vector per passage

export function fnv(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
/** A stamp of a source's passages; it names the source's part, so a changed source gets new fingerprints. */
export const vecPart = (texts: string[]) => `s:${docSig(texts)}`;
export const docSig = (texts: string[]) => `${texts.length}:${fnv(texts.join('\u0001'))}`;

/** A unit-length vector as one signed byte a number, base64. */
export function pack(v: number[]): string {
  let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1;
  const b = new Int8Array(v.length);
  v.forEach((x, i) => { b[i] = Math.max(-127, Math.min(127, Math.round((x / n) * 127))); });
  return Buffer.from(b.buffer).toString('base64');
}
export const unpack = (s: string) => { const b = Buffer.from(s, 'base64'); return new Int8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

/** Cosine closeness of a question (unit floats) and a passage (packed bytes). */
export function closeness(q: Float32Array, p: Int8Array): number {
  let s = 0; const n = Math.min(q.length, p.length);
  for (let i = 0; i < n; i++) s += q[i] * p[i];
  return s / 127;
}
export function unit(v: number[]): Float32Array {
  let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1;
  return Float32Array.from(v, x => x / n);
}

/** Word ranking and meaning ranking mixed: each passage scores 1/(60 + its place) in each list. */
export function fuse(lists: number[][], k = 60): number[] {
  const s = new Map<number, number>();
  for (const l of lists) l.forEach((i, r) => s.set(i, (s.get(i) ?? 0) + 1 / (k + r + 1)));
  return [...s].sort((a, b) => b[1] - a[1]).map(([i]) => i);
}
