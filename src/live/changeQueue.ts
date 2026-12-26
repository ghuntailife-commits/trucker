// Where changes made with View as wait for the agent's own screen (George, 2026-12-26).
//   dispatch-inbox-<agent>    new contacts, history and contact fields. One row, shared with the library and booking links.
//   dispatch-changes-<agent>  results that changed (src/app-store/changes.ts). One row per change, so sending never reads or
//                             rewrites what is already waiting. Screens on older code don't know it, so they can't take half.
// Rules: a read that fails is an error, never "nothing waiting". The agent's data is saved before anything is taken off the
// queue, and only what was applied is taken off. A refused change stays, marked, until the person who made it has seen it.
import { LIVE, db } from './supabase';
import { loadState, saveStateNow } from '../app-store/store';
import { isEmpty, mergeInbox, minusInbox, type Inbox } from '../app-store/inbox';
import { BATCH, type Refusal, type ResultChange, type Settled } from '../app-store/changes';
import { holdOpen, setStatus, unsaved } from './kvStore';

export interface Refused { agent: string; change: ResultChange; why: Refusal }
type Row = ResultChange & { refused?: Refusal };
export interface Waiting { inbox: Inbox | null; /** when the inbox row was last written */ stamp: string | null; changes: ResultChange[] }
/** The storage behind the queue, so the rules above can be tested without a database. */
export interface QueueStore {
  inbox(agent: string): Promise<{ value: Inbox | null; stamp: string | null }>;
  /** Writes the inbox only if nobody wrote it since `stamp`. False = someone did. */
  swapInbox(agent: string, value: Inbox, stamp: string | null): Promise<boolean>;
  rows(agent: string): Promise<Row[]>;
  put(agent: string, rows: Row[]): Promise<void>;
  drop(agent: string, ids: string[]): Promise<void>;
  /** Refused changes for everyone the signed-in person may see. */
  refused(): Promise<Refused[]>;
}

const inboxKey = (a: string) => `dispatch-inbox-${a}`, changesKey = (a: string) => `dispatch-changes-${a}`, PREFIX = 'dispatch-changes-';
const ok = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
const oldestFirst = (rows: Row[]) => rows.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

const live: QueueStore = {
  async inbox(agent) {
    const { data, error } = await db().from('kv').select('value,updated_at').eq('key', inboxKey(agent)).eq('part', 'all').maybeSingle();
    ok(error);
    return { value: (data?.value as Inbox | undefined) ?? null, stamp: (data?.updated_at as string | undefined) ?? null };
  },
  async swapInbox(agent, value, stamp) {
    const row = { value, updated_at: new Date().toISOString() };
    if (stamp === null) {
      const { data, error } = await db().from('kv').upsert({ key: inboxKey(agent), part: 'all', owner: agent, ...row }, { onConflict: 'key,part', ignoreDuplicates: true }).select('part');
      ok(error); return !!data?.length;
    }
    const { data, error } = await db().from('kv').update(row).eq('key', inboxKey(agent)).eq('part', 'all').eq('updated_at', stamp).select('part');
    ok(error); return !!data?.length;
  },
  async rows(agent) {
    const { data, error } = await db().from('kv').select('value').eq('key', changesKey(agent)).order('part').limit(1000);
    ok(error); return (data ?? []).map(r => r.value as Row);
  },
  async put(agent, rows) {
    const { error } = await db().from('kv').upsert(rows.map(r => ({ key: changesKey(agent), part: r.id, owner: agent, value: r, updated_at: new Date().toISOString() })), { onConflict: 'key,part' });
    ok(error);
  },
  async drop(agent, ids) { ok((await db().from('kv').delete().eq('key', changesKey(agent)).in('part', ids)).error); },
  async refused() {
    const { data, error } = await db().from('kv').select('key,value').like('key', `${PREFIX}%`).not('value->>refused', 'is', null).limit(100);
    ok(error); return (data ?? []).map(r => ({ agent: String(r.key).slice(PREFIX.length), change: r.value as Row, why: (r.value as Row).refused! }));
  },
};

// The demo keeps the same queue in this browser.
const REFUSED_IN = 'dispatch-changes-agents', DEMO = 'demo:';
/** A stamp that names one write. The demo has none, only the contents. */
export const onceStamp = (stamp: string | null): string | null => (stamp?.startsWith(DEMO) ? null : stamp);
const demo: QueueStore = {
  async inbox(agent) { const value = await loadState<Inbox>(inboxKey(agent)); return { value, stamp: value && DEMO + JSON.stringify(value) }; },
  async swapInbox(agent, value, stamp) {
    if ((await demo.inbox(agent)).stamp !== stamp) return false;
    await saveStateNow(inboxKey(agent), value); return true;
  },
  async rows(agent) { return (await loadState<Row[]>(changesKey(agent))) ?? []; },
  async put(agent, rows) {
    const m = new Map(((await loadState<Row[]>(changesKey(agent))) ?? []).map(r => [r.id, r]));
    for (const r of rows) m.set(r.id, r);
    await saveStateNow(changesKey(agent), [...m.values()]);
    await saveStateNow(REFUSED_IN, [...new Set([...((await loadState<string[]>(REFUSED_IN)) ?? []), agent])]);
  },
  async drop(agent, ids) { await saveStateNow(changesKey(agent), ((await loadState<Row[]>(changesKey(agent))) ?? []).filter(r => !ids.includes(r.id))); },
  async refused() {
    const agents = (await loadState<string[]>(REFUSED_IN)) ?? [];
    return (await Promise.all(agents.map(async agent => (await demo.rows(agent)).filter(r => r.refused).map(change => ({ agent, change, why: change.refused! }))))).flat();
  },
};
export const queue: QueueStore = LIVE ? live : demo;

/** What is waiting for this agent, the oldest changes first and at most one batch of them; the next read brings the rest.
 *  Throws when either read fails. */
export async function readWaiting(agent: string, q: QueueStore = queue): Promise<Waiting> {
  const [box, rows] = await Promise.all([q.inbox(agent), q.rows(agent)]);
  return { inbox: box.value, stamp: box.stamp, changes: oldestFirst(rows.filter(r => !r.refused)).slice(0, BATCH) };
}
export const nothing = (w: Waiting) => isEmpty(w.inbox) && !w.changes.length;

/** Takes off the queue what the agent's saved data now has. Call it only once that data is stored. */
export async function settle(agent: string, w: Waiting, settled: Settled[] = [], q: QueueStore = queue): Promise<void> {
  if (!isEmpty(w.inbox)) {
    // something new may have arrived since it was read: that part stays
    for (let i = 0; ; i++) {
      const now = i ? await q.inbox(agent) : { value: w.inbox, stamp: w.stamp };
      if (!now.value || await q.swapInbox(agent, minusInbox(now.value, w.inbox!), now.stamp)) break;
      if (i === 5) throw new Error('The inbox kept changing.');
    }
  }
  const why = new Map(settled.map(x => [x.id, x.why])), seen = w.changes.filter(c => why.has(c.id));
  const refused = seen.filter(c => why.get(c.id));
  if (refused.length) await q.put(agent, refused.map(c => ({ ...c, refused: why.get(c.id) })));
  const taken = seen.filter(c => !why.get(c.id)).map(c => c.id);
  for (let i = 0; i < taken.length; i += 100) await q.drop(agent, taken.slice(i, i + 100));   // the ids go in the web address, which has a length limit
}

/** Puts changes on an agent's queue. Resolves only when they are stored. */
export async function send(agent: string, inbox: Inbox, changes: ResultChange[], q: QueueStore = queue): Promise<void> {
  if (changes.length) await q.put(agent, changes);
  if (isEmpty(inbox)) return;
  for (let i = 0; i < 6; i++) { const now = await q.inbox(agent); if (await q.swapInbox(agent, mergeInbox(now.value, inbox), now.stamp)) return; }
  throw new Error('The inbox kept changing.');
}

type Job = { agent: string; inbox: Inbox; changes: ResultChange[]; done: (failed?: string) => void };
const jobs: Job[] = [];
let busy = false;
/** Sends in order and keeps trying: a change that could not be stored is never dropped, and never reported as sent.
 *  `told` hears about the first failure and about success. Leaving the page warns while anything is still here. */
export function sendLater(agent: string, inbox: Inbox, changes: ResultChange[], told: (failed?: string) => void, q: QueueStore = queue, wait = 5000) {
  holdOpen(1); jobs.push({ agent, inbox, changes, done: told });
  setStatus({ state: 'saving', at: Date.now() });
  if (!busy) void run(q, wait);
}
async function run(q: QueueStore, wait: number) {
  busy = true;
  let warned = false;
  while (jobs.length) {
    const j = jobs[0];
    try { await send(j.agent, j.inbox, j.changes, q); jobs.shift(); holdOpen(-1); warned = false; j.done(); }
    catch (e) {
      const error = (e as Error).message;
      setStatus({ state: 'failed', at: Date.now(), error });
      if (!warned) { warned = true; j.done(error); }
      await new Promise(r => setTimeout(r, wait));
    }
  }
  busy = false;
  if (!unsaved()) setStatus({ state: 'saved', at: Date.now() });
}
