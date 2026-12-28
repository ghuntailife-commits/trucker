// The pilot's side of the conversation with the server (T-030), kept apart from React so it can be tested by itself. It
// holds one person's visit: what is loaded, which taps are still unanswered, and what to drop the moment access ends.
import { mark } from './basics';
import { PILOT_AGENT } from './access';
import type { Send } from './client';
import type { Command, Preview } from './commands';
import type { Loaded } from './service';
import { readBackup, type Backup } from './shape';

/** `gone`: the visit ended while waiting, so nothing about it may be shown or saved. `op`: the tap that got no answer. */
export type Result = { ok: true; says: string } | { ok: false; error: string; stale?: boolean; again?: boolean; gone?: boolean; op?: string };
export type Looked = { ok: true; preview: Preview; seen: string; revision: number } | { ok: false; error: string; gone?: boolean };
export interface View { data: Loaded | null; state: 'off' | 'loading' | 'ready' | 'failed'; busy: boolean; note: string | null }
/** What a form was opened on: the version it was read from and the part it can change. */
export interface Base { revision: number; print: string }
export type Slice = (l: Loaded) => unknown;
export const baseOf = (l: Loaded, slice: Slice): Base => ({ revision: l.revision, print: mark(slice(l) ?? null) });
/** Has the part this form is about changed since the form read it? */
export const moved = (l: Loaded, b: Base, slice: Slice) => l.revision !== b.revision && mark(slice(l) ?? null) !== b.print;

/**
 * Three versions of a form's fields: as opened, as saved now, and as typed. A field the person didn't touch follows the
 * saved one. A field they did touch keeps their typing. `both` was changed in both places.
 */
export function mergeFields<T extends Record<string, string>>(opened: T, now: T, typed: T): { fields: T; theirs: (keyof T)[]; both: (keyof T)[] } {
  const keys = Object.keys(opened) as (keyof T)[], theirs = keys.filter(k => now[k] !== opened[k]);
  return { fields: Object.fromEntries(keys.map(k => [k, typed[k] !== opened[k] ? typed[k] : now[k]])) as unknown as T, theirs, both: theirs.filter(k => typed[k] !== opened[k] && typed[k] !== now[k]) };
}

export const BEHIND = 'Could not check for newer changes. What you see may be behind.';
export const LOST = 'No answer from Dispatch, so this may or may not have saved. Your typing is still here. Try again, it can\u2019t save twice.';
export const CHANGED = 'This was changed on another screen while you had it open. Look at what changed, then save.';
const GONE = { ok: false, error: 'You left this screen.', gone: true } as const;
const OUT = [401, 403, 404];   // signed out, not allowed, switched off

export function createSession(p: { send: Send; onChange: () => void; newOp?: () => string }) {
  const newOp = p.newOp ?? (() => crypto.randomUUID());
  let view: View = { data: null, state: 'off', busy: false, note: null }, visit = 0, wanted = false, cut = new AbortController(), working = false;
  /** Taps with no clear answer yet. The same change sent again carries the same number, whatever was refreshed in between. */
  const open = new Map<string, string>();
  const set = (x: Partial<View>) => { view = { ...view, ...x }; p.onChange(); };
  /** Everything about this visit goes, and every answer still on its way will be ignored. */
  const clear = (state: View['state']) => { visit++; cut.abort(); cut = new AbortController(); working = false; open.clear(); set({ data: null, state, busy: false, note: null }); };

  const take = (x: unknown) => {
    const l = x as Loaded | null | undefined, had = view.data;
    if (l?.agent !== PILOT_AGENT || (had && (l.revision < had.revision || (l.revision === had.revision && l.at < had.at)))) return;   // an older answer that came in late
    for (const [what, op] of open) if (l.history.some(h => h.op === op)) open.delete(what);
    set({ data: l, state: 'ready', note: null });
  };
  /** Sends one request. Null means the visit is over and the answer must not be used. */
  const talk = async (method: 'GET' | 'POST', body?: unknown): Promise<{ status: number; body: Record<string, unknown> } | null> => {
    const mine = visit;
    let r: { status: number; body: Record<string, unknown> };
    try { r = await p.send(method, PILOT_AGENT, body, cut.signal); } catch { r = { status: 0, body: {} }; }
    if (mine !== visit) return null;
    if (OUT.includes(r.status)) { clear('off'); return null; }
    return r;
  };

  const refresh = async () => {
    if (!wanted) return;
    const r = await talk('GET');
    if (!r) return;
    if (r.status === 200) take(r.body); else set({ state: view.data ? 'ready' : 'failed', note: BEHIND });
  };

  const write = async (what: unknown, body: (op: string, expected: number) => unknown, expected?: number): Promise<Result> => {
    if (!view.data) return { ok: false, error: 'Not loaded yet.' };
    if (working) return { ok: false, error: 'Still saving the last change.' };   // a double tap
    working = true; set({ busy: true });
    const key = mark(what), op = open.get(key) ?? newOp(), done = <T extends Result>(r: T) => { working = false; set({ busy: false }); return r; };
    open.set(key, op);
    const r = await talk('POST', body(op, expected ?? view.data.revision));
    if (!r) return GONE;
    if (r.status === 0 || r.status >= 500) {   // no clear answer. The history says whether it went through
      await refresh();
      if (!view.data) return GONE;
      const h = view.data.history.find(x => x.op === op);
      return done(h ? { ok: true, says: h.says } : { ok: false, error: LOST, op });
    }
    open.delete(key);
    if (r.body.now) take(r.body.now);
    if (r.status === 200) { if (!r.body.now) set({ note: `Saved. ${BEHIND}` }); return done({ ok: true, says: String(r.body.says ?? 'Saved') }); }
    return done({ ok: false, error: String(r.body.error ?? 'That did not save.'), stale: !!r.body.stale, again: !!r.body.again });
  };

  return {
    get view() { return view; },
    start() { wanted = true; clear('loading'); return refresh(); },
    stop() { wanted = false; if (view.state !== 'off' || view.data || working) clear('off'); else visit++; },
    refresh,
    /** Saves a change made on `base`. When that part has changed since, nothing is sent and the form has to show it first. */
    async save(command: Command, x: { base?: Base; slice?: Slice; seen?: string; revision?: number; accepted?: string[] } = {}): Promise<Result> {
      const l = view.data;
      if (l && x.base && x.slice && moved(l, x.base, x.slice)) return { ok: false, error: CHANGED, stale: true };
      // an ICM number belongs to the version its preview was made on. Any other form may follow along while its own part is the same
      if (l && x.revision != null && x.revision !== l.revision) { const op = open.get(mark(command)); if (!op) return { ok: false, error: 'Something was saved since this preview. Check it again.', again: true }; }
      return write(command, (op, expected) => ({ action: 'save', op, expected, command, seen: x.seen ?? null, accepted: x.accepted ?? [] }), x.revision);
    },
    undo: (revision: number) => write(['undo', revision], (op, expected) => ({ action: 'undo', op, expected, revision })),
    /** `on` is the version the person was shown the restore against. */
    async restore(b: Backup, on: number): Promise<Result> {
      if (view.data && view.data.revision !== on && !open.has(mark(['restore', b.revision, b.print]))) return { ok: false, error: 'Something was saved since you looked at this backup. Look again, then restore.', again: true };
      return write(['restore', b.revision, b.print], (op, expected) => ({ action: 'restore', op, expected, backup: { revision: b.revision, at: b.at, print: b.print, doc: b.doc } }), on);
    },
    async preview(command: Command): Promise<Looked> {
      const r = await talk('POST', { action: 'preview', command });
      if (!r) return GONE;
      return r.status === 200 ? { ok: true, preview: r.body.preview as Preview, seen: String(r.body.seen), revision: Number(r.body.revision) } : { ok: false, error: r.status === 0 || r.status >= 500 ? 'No answer from Dispatch. Your typing is still here. Try again.' : String(r.body.error ?? 'Could not work that out.') };
    },
    /** The backup, checked the same way a restore would check it, so a file that can't be restored is never handed over. */
    async backup(): Promise<{ ok: true; backup: Backup } | { ok: false; error: string; gone?: boolean }> {
      const r = await talk('POST', { action: 'backup' });
      if (!r) return GONE;
      if (r.status !== 200) return { ok: false, error: String((r.status > 0 && r.body.error) || 'Could not make the backup. Nothing was changed.') };
      const b = readBackup(r.body.backup);
      return b.ok ? b : { ok: false, error: 'The backup did not pass its own check, so it was not downloaded. Nothing was changed.' };
    },
  };
}
export type Session = ReturnType<typeof createSession>;
