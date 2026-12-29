// How an agent's own email wording is kept. Versions of Dispatch before every piece became editable save the whole
// of dispatch-emails-<agent> and drop pieces they don't know, so an old tab left open could erase newer settings (Codex
// review of PR #90, F2). This version only reads that copy. It writes to dispatch-emails2-<agent>, which old versions
// never touch. No migration: what was saved before is still used until the agent changes that piece here.
// Pure except save/load, which take the storage calls; tested in test/myEmailsStore.test.ts.
import { cleanMyEmails, type MyEmails } from './words';

export const oldEmailsKey = (agent: string) => `dispatch-emails-${agent}`;
export const emailsKey = (agent: string) => `dispatch-emails2-${agent}`;

/** v: the agent's wording, LEFT_OUT, or '' for back to the standard. was: what the old copy said each time this was saved. */
export interface SavedPiece { v: string; was: (string | null)[] }
export type SavedEmails = Record<string, SavedPiece>;

const isPiece = (x: unknown): x is SavedPiece => !!x && typeof x === 'object' && typeof (x as SavedPiece).v === 'string' && Array.isArray((x as SavedPiece).was);
const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});

/** The wording in use. A piece saved here wins, unless an old version has since been used to give it different words:
 *  re-saving words the old copy already had (a stale tab) doesn't count. */
export function inUse(oldCopy: unknown, saved: unknown): MyEmails {
  const old = cleanMyEmails(oldCopy), out: Record<string, string> = { ...old };
  for (const [k, p] of Object.entries(obj(saved))) if (isPiece(p) && p.was.includes(old[k] ?? null)) out[k] = p.v;
  return cleanMyEmails(out);
}

/** Only the pieces changed between opening the editor (base) and saving (next) are written; everything else in the
 *  saved copy is kept as it is, also pieces this version doesn't know. */
export function withEdits(oldCopy: unknown, saved: unknown, base: MyEmails, next: MyEmails): Record<string, unknown> {
  const old = cleanMyEmails(oldCopy), b = cleanMyEmails(base), n = cleanMyEmails(next);
  const out: Record<string, unknown> = { ...obj(saved) };
  for (const k of new Set([...Object.keys(b), ...Object.keys(n)])) {
    if (b[k] === n[k]) continue;
    const p = out[k], seen = isPiece(p) ? p.was : [], now = old[k] ?? null;
    out[k] = { v: n[k] ?? '', was: [...seen.filter(x => x !== now), now].slice(-20) } satisfies SavedPiece;
  }
  return out;
}

type Load = (key: string) => Promise<unknown>;
type Save = (key: string, value: unknown) => Promise<void>;
export async function loadMyEmails(agent: string, load: Load): Promise<MyEmails> {
  const [old, saved] = await Promise.all([load(oldEmailsKey(agent)), load(emailsKey(agent))]);
  return inUse(old, saved);
}
/** Reads what is stored now, adds the agent's changes and saves. Throws, and writes nothing, when it can't read. */
export async function saveMyEmails(agent: string, base: MyEmails, next: MyEmails, load: Load, save: Save): Promise<MyEmails> {
  const [old, saved] = await Promise.all([load(oldEmailsKey(agent)), load(emailsKey(agent))]);
  const merged = withEdits(old, saved, base, next);
  await save(emailsKey(agent), merged);
  return inUse(old, merged);
}
