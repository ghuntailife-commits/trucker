// Splits a saved state into parts so a change re-saves only what changed: one part per contact list,
// one per month of the activity log, and one for everything else. Pure functions, tested in test/parts.test.ts.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;
const month = (t: number) => new Date(t).toISOString().slice(0, 7);

/** Which person a storage key belongs to ('shared' = team settings everyone can read). */
export function ownerOf(key: string, admin = 'george'): string {
  const m = key.match(/^(?:dispatch-agent|dispatch-inbox|dispatch-changes|dispatch-cell|dispatch-sig|dispatch-lic|dispatch-goals|dispatch-homeview|dispatch-coach|dispatch-events|dispatch-libreturn|dispatch-tz|dispatch-findtoday|dispatch-texts|dispatch-emails|dispatch-emails2|dispatch-meet-pins|dispatch-card|dispatch-phone|dispatch-vm|trucker-numsheet)-(.+?)(?:-v\d+)?$/);
  if (m) return m[1];
  if (key === 'trucker-team-v1' || key === 'dispatch-team-playbook' || key === 'dispatch-team-teach' || key === 'dispatch-team-knowledge') return 'shared';
  return admin;
}

// A big list is cut into slices so a change re-saves one slice, not all 32,000 contacts (George, 2026-12-12: "the huge
// list of 32,000 contacts is very laggy"). Each contact's slice comes from its id, so adding or removing contacts never
// moves the others to another slice. Lists up to 2 × SLICE stay whole, under the same part name as before.
export const SLICE = 1500;
const SEP = '~~';
/** How many slices a list of n contacts is cut into (1, or a power of two). */
export const slicesFor = (n: number) => (n <= 2 * SLICE ? 1 : 2 ** Math.ceil(Math.log2(n / SLICE)));
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** The contact library's key: kept in slices too, with no history log. */
export const LIBRARY_KEY = 'dispatch-library-v1';

function sliceLists(contacts: Obj[], parts: Record<string, unknown>): string[] {
  const lists: Record<string, Obj[]> = {};
  for (const c of contacts) (lists[c.list ?? ''] ??= []).push(c);
  for (const [l, cs] of Object.entries(lists)) {
    const k = slicesFor(cs.length);
    if (k === 1) { parts[`c:${l}`] = cs; continue; }
    const out: Obj[][] = Array.from({ length: k }, () => []);
    for (const c of cs) out[hash(String(c.id)) % k].push(c);
    out.forEach((sl, i) => { if (sl.length) parts[`c:${l}${SEP}${i}/${k}`] = sl; });
  }
  return Object.keys(lists);
}

export function split(value: unknown, key?: string): Record<string, unknown> {
  const v = value as Obj;
  const lib = key === LIBRARY_KEY && !!v && typeof v === 'object' && Array.isArray(v.contacts);
  if (!lib && (!v || typeof v !== 'object' || !Array.isArray(v.contacts) || !Array.isArray(v.log))) return { all: value };
  const parts: Record<string, unknown> = {};
  const order = sliceLists(v.contacts, parts);
  if (!lib) {
    const logs: Record<string, unknown[]> = {};
    for (const e of v.log) (logs[month(e.at)] ??= []).push(e);
    for (const [m, es] of Object.entries(logs)) parts[`l:${m}`] = es;
  }
  const { contacts: _c, log: _l, ...rest } = v;
  parts.rest = { ...rest, order, ...(lib ? { noLog: 1 } : {}) };
  return parts;
}

/** Contacts of a list that was cut into slices, back in a steady order: the list's own order (seq), else when added. */
function sortSliced(cs: Obj[]): Obj[] {
  return cs.sort((a, b) => (typeof a.seq === 'number' && typeof b.seq === 'number' ? a.seq - b.seq : 0)
    || (a.addedAt ?? 0) - (b.addedAt ?? 0) || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
}

export function join(parts: Record<string, unknown>): unknown {
  const rest = parts.rest as Obj | undefined;
  if ('all' in parts && !rest) return parts.all;
  if (!rest) return null;
  const { order = [], noLog, ...others } = rest;
  const byList = new Map<string, { whole?: Obj[]; slices: Obj[][] }>();
  for (const k of Object.keys(parts)) {
    if (!k.startsWith('c:')) continue;
    const name = k.slice(2), at = name.lastIndexOf(SEP);
    const l = at < 0 ? name : name.slice(0, at);
    const e = byList.get(l) ?? { slices: [] }; byList.set(l, e);
    const v = (parts[k] as Obj[]) ?? [];
    if (at < 0) e.whole = v; else e.slices.push(v);
  }
  const lists = [...byList.keys()];
  const sorted = [...order.filter((l: string) => byList.has(l)), ...lists.filter(l => !order.includes(l))];
  const contacts = sorted.flatMap(l => {
    const e = byList.get(l)!;
    if (!e.slices.length) return e.whole ?? [];
    // while a list changes size, a whole copy and slices can both be there for a moment: one contact once
    const seen = new Set<string>(), out: Obj[] = [];
    for (const c of [...e.slices.flat(), ...(e.whole ?? [])]) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    return sortSliced(out);
  });
  if (noLog) return { ...others, contacts };
  const log = Object.keys(parts).filter(k => k.startsWith('l:')).sort().flatMap(k => parts[k] as Obj[]).sort((a, b) => a.at - b.at);
  return { ...others, contacts, log };
}

/**
 * Someone else saved this part since this screen last saved it (George, 2026-11-27: Ivan's open screen kept wiping
 * contacts the admin imported). Keep their changes and lay ours on top, contact by contact: `base` is what this
 * screen last saved, `mine` what it has now, `theirs` what is in the database. Contact lists merge by id (our edits
 * and removals win, contacts only they have stay); history months keep every line from both.
 */
export function mergePart(part: string, base: unknown, mine: unknown, theirs: unknown): unknown {
  if (!Array.isArray(mine) || !Array.isArray(theirs)) return mine;
  if (part.startsWith('l:')) {
    const k = (e: Obj) => `${e.at}|${e.contactId}|${e.kind}|${e.tag ?? ''}`;
    const seen = new Set((mine as Obj[]).map(k));
    return [...(mine as Obj[]), ...(theirs as Obj[]).filter(e => !seen.has(k(e)))].sort((a, b) => a.at - b.at);
  }
  if (!part.startsWith('c:')) return mine;
  const b = new Map((Array.isArray(base) ? base as Obj[] : []).map(c => [c.id, JSON.stringify(c)]));
  const m = new Map((mine as Obj[]).map(c => [c.id, c]));
  const out: Obj[] = [];
  const used = new Set<string>();
  for (const t of theirs as Obj[]) {
    const my = m.get(t.id);
    if (my) { out.push(b.get(t.id) === JSON.stringify(my) ? t : my); used.add(t.id); }   // unchanged here: take theirs
    else if (!b.has(t.id)) out.push(t);                                                    // only they have it: keep
    // else: this screen removed it: leave it out
  }
  for (const c of mine as Obj[]) if (!used.has(c.id)) out.push(c);                         // new here
  return out;
}
