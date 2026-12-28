// What the pilot's one private route does (T-030). It runs after the access check. The store is passed in, so the same code
// runs against Supabase, the throwaway test database and the offline preview.
import { z } from 'zod';
import { dayOf, dayText, mark, same } from './basics';
import { changesBetween, Command, NEEDS_PREVIEW, preview, run, takeBack, type Change, type Ctx, type Preview } from './commands';
import { peopleOf, type Doc } from './doc';
import { closesFrom, saleFacts, type SaleFact } from './sales';
import { addsUp, moment, readDoc, type Backup, type Line } from './shape';
import { heldOf } from './view';

/** `op` is the number of the tap that made it, so a screen that lost its answer can find out what happened. */
export interface Entry { revision: number; op: string; at: number; kind: string; says: string; undoes: number | null; undone: boolean }
export interface Saved { revision: number; doc: Doc }
export interface SaveAsk { expected: number; op: string; print: string; kind: string; says: string; changes: Change[]; doc: Doc; undoes: number | null }
export type SaveAnswer = { state: 'saved' | 'repeat'; revision: number } | { state: 'stale'; revision: number } | { state: 'reused' };
export interface Store {
  load(): Promise<Saved>;
  /** All or nothing: the new document, its history line and the revision move together, or none of them do. */
  save(x: SaveAsk): Promise<SaveAnswer>;
  /** An earlier save with this tap's own number, if there was one. */
  find(op: string): Promise<{ revision: number; print: string } | null>;
  history(limit: number): Promise<Entry[]>;
  changes(revision: number): Promise<{ changes: Change[]; undone: boolean; says: string } | null>;
  /** The document and every history line, oldest first, read together so they are always one revision. */
  backup(): Promise<Saved & { history: Line[] }>;
  /** George's saved Dispatch sales. Read only. */
  sales(): Promise<unknown>;
}

const op = z.string().regex(/^[A-Za-z0-9-]{16,64}$/), rev = z.number().int().min(0);
/** What a restore sends: the document and its fingerprint. The browser has already checked the file's history against it. */
const Restore = z.strictObject({ revision: rev, at: moment, print: z.string().max(40), doc: z.unknown() });
export const Ask = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('preview'), command: Command }),
  z.strictObject({ action: z.literal('save'), op, expected: rev, command: Command, seen: z.string().max(40).nullable(), accepted: z.array(z.string().max(40)).max(20) }),
  z.strictObject({ action: z.literal('undo'), op, expected: rev, revision: rev }),
  z.strictObject({ action: z.literal('backup') }),
  z.strictObject({ action: z.literal('restore'), op, expected: rev, backup: Restore }),
]);
export type Ask = z.infer<typeof Ask>;

/** The screen's whole picture. `facts` holds only what sales.ts allows out. */
export interface Loaded { agent: string; revision: number; doc: Doc; facts: SaleFact[]; unreadable: number; history: Entry[]; at: number }
export interface Reply { status: number; body: Record<string, unknown> }
const out = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const UNSURE = 'Dispatch could not confirm that save. It may have gone through. Try again, it can\u2019t save twice.';
const STALE = 'Something was saved on another screen first. Here is the newest version. Check it, then save again.';

export async function loadAll(store: Store, agent: string, now: number): Promise<Loaded> {
  const [saved, raw, history] = await Promise.all([store.load(), store.sales(), store.history(60)]);
  return { agent, ...saved, ...saleFacts(raw), history, at: now };
}
const ctxFor = (l: Pick<Loaded, 'doc' | 'facts'>, now: number, tz: string, newId: string): Ctx => {
  const closes = closesFrom(l.facts, l.doc, tz);
  return { now, today: dayOf(now, tz), people: peopleOf(closes), held: heldOf(closes), newId };
};
/** Ties a confirmation to one exact preview: the saved version it was made on, the command and the numbers shown. */
const seal = (revision: number, x: Command, p: Preview) => mark([revision, x, p.before, { gross: p.after.gross, net: p.after.net }, p.warnings]);

export async function handle(ask: Ask, store: Store, agent: string, now: number, tz: string): Promise<Reply> {
  /** The answer, with the newest version when it can be read. A save that went through is never reported as failed. */
  const fresh = async (status: number, extra: Record<string, unknown>) => out(status, { ...extra, now: await loadAll(store, agent, now).catch(() => null) });
  if (ask.action === 'backup') {
    const b = await store.backup();
    if (!addsUp(b)) return out(500, { error: 'The saved history does not add up to what is on screen, so no backup was made. Nothing was changed. Tell whoever looks after Dispatch.' });
    return out(200, { backup: { kind: 'dispatch-production-pilot', v: 1, revision: b.revision, at: now, print: mark(b.doc), doc: b.doc, history: b.history } satisfies Backup });
  }
  const l = await loadAll(store, agent, now);
  if (ask.action === 'preview') {
    const p = preview(l.doc, ask.command, ctxFor(l, now, tz, 'preview'));
    return p.ok ? out(200, { preview: p.preview, seen: seal(l.revision, ask.command, p.preview), revision: l.revision }) : out(422, { error: p.error });
  }

  const finish = async (x: Omit<SaveAsk, 'expected' | 'op' | 'print'>): Promise<Reply> => {
    let a: SaveAnswer;
    // the database may have saved it even though the answer never came back, so this never says that nothing changed
    try { a = await store.save({ ...x, expected: ask.expected, op: ask.op, print }); } catch { return out(503, { error: UNSURE, unsure: true }); }
    if (a.state === 'reused') return out(409, { error: 'That save was already used for something else. Try again.' });
    if (a.state === 'stale') return fresh(409, { error: STALE, stale: true });
    return fresh(200, { says: x.says, revision: a.revision, repeat: a.state === 'repeat' });
  };
  const print = mark(ask.action === 'save' ? ask.command : ask.action === 'undo' ? ['undo', ask.revision] : ['restore', ask.backup.revision, ask.backup.print]);
  // The same tap sent twice, or a retry after a lost answer: the store recognizes it before anything else is judged.
  const before = await store.find(ask.op);
  if (before?.print === print) return fresh(200, { says: 'Already saved', revision: before.revision, repeat: true });
  if (before) return out(409, { error: 'That save was already used for something else. Try again.' });
  if (ask.expected !== l.revision) return fresh(409, { error: STALE, stale: true });

  if (ask.action === 'save') {
    const c = ctxFor(l, now, tz, ask.op);
    if (NEEDS_PREVIEW.includes(ask.command.do)) {
      const p = preview(l.doc, ask.command, c);
      if (!p.ok) return out(422, { error: p.error });
      if (ask.seen !== seal(l.revision, ask.command, p.preview)) return out(409, { error: 'Look at the preview again. Something changed since it was made.', again: true });
      if (p.preview.warnings.some(w => !ask.accepted.includes(w.code))) return out(422, { error: 'Confirm the warnings in the preview first.' });
    }
    const r = run(l.doc, ask.command, c);
    if (!r.ok) return out(422, { error: r.error });
    const changes = changesBetween(l.doc, r.doc);
    if (!changes.length) return out(422, { error: 'Nothing changed.' });
    return finish({ kind: ask.command.do, says: r.says, changes, doc: r.doc, undoes: null });
  }
  if (ask.action === 'undo') {
    const h = await store.changes(ask.revision);
    if (!h) return out(422, { error: 'That change is not in the history.' });
    if (h.undone) return out(409, { error: 'That change was already taken back.' });
    const t = takeBack(l.doc, h.changes);
    if (!t.ok) return out(409, { error: t.error });
    return finish({ kind: 'undo', says: `Took back: ${h.says}`, changes: changesBetween(l.doc, t.doc), doc: t.doc, undoes: ask.revision });
  }
  const doc = readDoc(ask.backup.doc);
  if (!doc || mark(doc) !== ask.backup.print) return out(422, { error: 'That backup file is damaged or was edited. Nothing was changed.' });
  if (same(doc, l.doc)) return out(422, { error: 'That backup matches what is here now.' });
  return finish({ kind: 'restore', says: `Restored the backup made ${dayText(dayOf(ask.backup.at, tz))}, change ${ask.backup.revision}`, changes: changesBetween(l.doc, doc), doc, undoes: null });
}
