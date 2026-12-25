// Finds new receipt mail in one approved mailbox and saves what it learns (T-030). Safe to stop anywhere and run again.
// Returns counts and codes only. It takes no logger, so nothing from a message can reach a log.
import { checkAccess, checkPin, fingerprinter, grantKeyOf, pinOf, RECEIPTS_OFF, type Denied, type Fingerprint, type MailboxGrant, type Pin, type ReceiptsConfig } from './access';
import { ReaderError, type GmailMessage, type GmailReader, type Page, type ReaderCode } from './gmail';
import { readMessage } from './read';
import { checkSender, type TrustedSource } from './sender';
import type { GrantScope, ReceiptRecord, Scope } from './types';

/** A scan that is under way. Saved after every finished page. */
export type Pass =
  | { type: 'full'; anchor: string; after: number; pageToken: string | null; startedAt: number }
  | { type: 'history'; start: string; end: string | null; pageToken: string | null; startedAt: number };
/** Time in which mail may have been missed. Stays until a person reconciles it: a rescan can't prove nothing was lost. */
export interface Gap { from: number; to: number }
/** A message to look at again. An ID and a code, nothing about its contents. */
export interface Deferred {
  id: string;
  /** sender: not approved, not verified or in the wrong role. unrecordedSend: outgoing, but no send of ours has this ID. */
  why: 'sender' | 'unrecordedSend' | 'malformed';
  /** The approved senders it was judged against. A different list means judge it again. */
  sources: string;
}
export interface Cursor {
  /** The exact consent this position belongs to. */
  grantKey: string;
  /** Everything up to here has been read and saved. Moves only when a whole pass is finished. */
  historyId: string | null; completedAt: number | null;
  pass: Pass | null;
  gaps: Gap[]; reconciled: (Gap & { by: string; evidenceRef: string; at: number })[];
  deferred: Deferred[];
}

/**
 * Private storage. No real one exists yet. Every call has to be limited to the scope it is given, and every write has to check
 * `stillAllowed(pin, the live consents, now)` in the same transaction and answer 'denied' without writing if it fails.
 */
export interface ReceiptStore {
  /** One per agent and mailbox, whatever consent it was made under. */
  loadCursor(s: Scope): Promise<{ cursor: Cursor; version: number } | null>;
  /** Saves only if the stored version is still `version` (0 = none yet). False = another run got there first. */
  saveCursor(s: Scope, cursor: Cursor, version: number, pin: Pin): Promise<boolean | 'denied'>;
  has(s: GrantScope, messageId: string): Promise<boolean>;
  /** Saves once per consent and message. Must be durable before it returns. */
  add(s: GrantScope, r: ReceiptRecord, pin: Pin): Promise<'added' | 'exists' | 'denied'>;
  /** Replaces a record only while the stored one is held as senderUnverified or wrongSource. */
  replace(s: GrantScope, r: ReceiptRecord, pin: Pin): Promise<'replaced' | 'kept' | 'denied'>;
}

/** A questionnaire Dispatch sent, with the ID Gmail returned. */
export interface AcceptedSend { attemptId: string; messageId: string }
export interface SyncDeps {
  who: Scope;
  /** Read again before every Gmail call and every save. */
  grants: () => Promise<MailboxGrant[]>;
  reader: GmailReader; store: ReceiptStore; sources: TrustedSource[]; sends: AcceptedSend[];
  secret: Uint8Array; now: () => number;
}
export interface SyncReport {
  status: 'off' | 'denied' | 'wrongMailbox' | 'done' | 'more' | 'interrupted' | 'busyElsewhere';
  reason: Denied | ReaderCode | 'storage' | 'tooManyDeferred' | null;
  pages: number; seen: number; added: number; updated: number; duplicates: number; ignored: number; held: number; resynced: boolean;
  /** True on every run until all gaps are reconciled. */
  gap: boolean; openGaps: number;
  /** Messages still waiting to be looked at again. */
  deferred: number;
}

const DAY = 86_400_000;
/** Past this the run stops and says so, instead of dropping one. */
const MAX_DEFERRED = 1000;
class Stop extends Error { constructor(readonly status: SyncReport['status'], readonly reason: SyncReport['reason']) { super(status); } }
/** Storage errors can quote a row, so only the fact that it failed is passed on. */
async function stored<T>(f: () => Promise<T>): Promise<T> { try { return await f(); } catch { throw new Stop('interrupted', 'storage'); } }

/** One consent, fixed for the whole run. Any change to it ends the run. */
async function openSession(d: Pick<SyncDeps, 'who' | 'grants' | 'secret' | 'now'>) {
  const who: Scope = { agentId: d.who.agentId, mailboxId: d.who.mailboxId }, first = checkAccess(who, await stored(d.grants), d.now());
  if (!first.ok) throw new Stop('denied', first.reason);
  const pin = pinOf(first.grant), fp = fingerprinter(d.secret, who.agentId), scope: GrantScope = { ...who, grantKey: grantKeyOf(pin, fp) };
  const guard = async () => { const a = checkPin(pin, await stored(d.grants), d.now()); if (!a.ok) throw new Stop('denied', a.reason); };
  return { who, pin, fp, scope, guard };
}
type Session = Awaited<ReturnType<typeof openSession>>;

export async function syncReceipts(d: SyncDeps, cfg: Readonly<ReceiptsConfig> = RECEIPTS_OFF): Promise<SyncReport> {
  const out: SyncReport = { status: 'off', reason: null, pages: 0, seen: 0, added: 0, updated: 0, duplicates: 0, ignored: 0, held: 0, resynced: false, gap: false, openGaps: 0, deferred: 0 };
  if (cfg.enabled !== true) return out;
  try {
    await run(d, cfg, await openSession(d), out);
    return out;
  } catch (e) {
    if (e instanceof Stop) return { ...out, status: e.status, reason: e.reason };
    return { ...out, status: 'interrupted', reason: e instanceof ReaderError ? e.code : 'failed' };
  }
}

async function run(d: SyncDeps, cfg: Readonly<ReceiptsConfig>, s: Session, out: SyncReport) {
  const { labelId } = s.pin;
  /** Checks the consent on both sides of every Gmail call, so nothing that arrives after a change is used. */
  const ask = async <T>(f: () => Promise<T>): Promise<T> => {
    await s.guard();
    try { return await f(); } finally { await s.guard(); }
  };
  const account = async () => { const p = await ask(() => d.reader.profile()); if (p.address !== s.pin.address) throw new Stop('wrongMailbox', null); return p; };
  const profile = await account(), sources = s.fp('sources', JSON.stringify(d.sources));
  const saved = await stored(() => d.store.loadCursor(s.who)), old = saved?.cursor;
  let version = saved?.version ?? 0;
  // A new consent starts over. Gaps stay open, and messages waiting for another look are looked at again.
  let cur: Cursor = old?.grantKey === s.scope.grantKey ? old
    : { grantKey: s.scope.grantKey, historyId: null, completedAt: null, pass: null, gaps: old?.gaps ?? [], reconciled: old?.reconciled ?? [], deferred: (old?.deferred ?? []).map(x => ({ ...x, sources: '' })) };
  const note = () => { out.openGaps = cur.gaps.length; out.gap = cur.gaps.length > 0; out.deferred = cur.deferred.length; };
  note();
  const save = async (next: Cursor) => {
    if (next.deferred.length > MAX_DEFERRED) throw new Stop('interrupted', 'tooManyDeferred');
    await s.guard();
    const r = await stored(() => d.store.saveCursor(s.who, next, version, s.pin));
    if (r === 'denied') { await s.guard(); throw new Stop('denied', 'grantChanged'); }
    if (!r) throw new Stop('busyElsewhere', null);
    version++; cur = next; note();
  };
  /** Noted before the held record is written. The other way round, a crash in between would leave a held record nobody looks at again. */
  const defer = async (x: Deferred) => { if (!cur.deferred.some(y => y.id === x.id && y.why === x.why && y.sources === x.sources)) await save({ ...cur, deferred: [...cur.deferred.filter(y => y.id !== x.id), x] }); return x; };
  const look = (id: string, after: number | null, again: boolean) => one({ d, s, sources, ask, defer, out }, id, after, again);

  // The mailbox position is taken before the first page, so mail arriving during the scan is picked up next time.
  const full = (anchor: string, after: number): Pass => ({ type: 'full', anchor, after, pageToken: null, startedAt: d.now() });
  if (!cur.pass) await save({ ...cur, pass: cur.historyId ? { type: 'history', start: cur.historyId, end: null, pageToken: null, startedAt: d.now() } : full(profile.historyId, d.now() - (old ? cfg.resyncDays : cfg.firstDays) * DAY) });

  // Earlier messages first: the senders may be approved now, or the send recorded.
  const due = cur.deferred.filter(x => x.why === 'malformed' || x.sources === '' || (x.why === 'sender' ? x.sources !== sources : d.sends.some(y => y.messageId === x.id)));
  for (const x of due.slice(0, cfg.pageSize)) {
    const still = await look(x.id, null, true), rest = cur.deferred.filter(y => y.id !== x.id);
    const next = still ? [...rest, still] : rest;
    if (JSON.stringify(next) !== JSON.stringify(cur.deferred)) await save({ ...cur, deferred: next });
  }

  let retriedPage = false;
  while (out.pages < cfg.maxPages) {
    const pass = cur.pass!;
    if (out.pages) await account();
    let page: Page & { historyId?: string };
    try {
      page = await ask<Page & { historyId?: string }>(() => (pass.type === 'full' ? d.reader.list({ labelId, after: pass.after, pageSize: cfg.pageSize, pageToken: pass.pageToken })
        : d.reader.history({ labelId, start: pass.start, pageSize: cfg.pageSize, pageToken: pass.pageToken })));
    } catch (e) {
      const code = e instanceof ReaderError ? e.code : null;
      if (code === 'historyExpired' && pass.type === 'history') {
        // Gmail dropped the history. Go through the label again as far back as allowed: an old message may have been labelled
        // since. Even so, something could have come and gone, so the gap stays open.
        out.resynced = true;
        await save({ ...cur, pass: full(profile.historyId, d.now() - cfg.resyncDays * DAY), gaps: [...cur.gaps, { from: cur.completedAt ?? 0, to: d.now() }] });
        continue;
      }
      // A saved page token can go stale between runs. Start this pass again once.
      if (code === 'badPage' && !retriedPage) { retriedPage = true; await save({ ...cur, pass: { ...pass, pageToken: null } }); continue; }
      throw e;
    }
    out.pages++;
    const waiting = new Map(cur.deferred.map(x => [x.id, x]));
    for (const id of page.ids) {
      const again = await look(id, pass.type === 'full' ? pass.after : null, waiting.has(id));
      if (again) waiting.set(id, again); else waiting.delete(id);
    }
    const deferred = [...waiting.values()];
    // The first page's position is used, never a later one: mail between the two would be missed.
    const end = pass.type === 'full' ? pass.anchor : pass.end ?? page.historyId!;
    if (page.nextPageToken) { await save({ ...cur, deferred, pass: pass.type === 'full' ? { ...pass, pageToken: page.nextPageToken } : { ...pass, end, pageToken: page.nextPageToken } }); continue; }
    await account();
    await save({ ...cur, deferred, historyId: end, completedAt: pass.startedAt, pass: null });
    out.status = due.length > cfg.pageSize ? 'more' : 'done';
    return;
  }
  out.status = 'more';
}

interface Look { d: SyncDeps; s: Session; sources: string; ask: <T>(f: () => Promise<T>) => Promise<T>; defer: (x: Deferred) => Promise<Deferred>; out: SyncReport }
/**
 * Headers first. The body is read only for an approved, verified sender inside the label and time window. Returns the message if it
 * has to be looked at again later. `again` = it was deferred before, so a held record may be replaced.
 */
async function one({ d, s, sources, ask, defer, out }: Look, id: string, after: number | null, again: boolean): Promise<Deferred | null> {
  out.seen++;
  const { labelId } = s.pin, later = (why: Deferred['why']): Deferred => ({ id, why, sources });
  await s.guard();
  const known = await stored(() => d.store.has(s.scope, id));
  if (known && !again) { out.duplicates++; return null; }
  const usable = (m: GmailMessage | null): m is GmailMessage => !!m && m.labelIds.includes(labelId) && !m.labelIds.some(l => l === 'SPAM' || l === 'TRASH' || l === 'DRAFT') && (after == null || m.at >= after);
  const keep = async (r: ReceiptRecord) => {
    await s.guard();
    const done = await stored(() => (known ? d.store.replace(s.scope, r, s.pin) : d.store.add(s.scope, r, s.pin)));
    if (done === 'denied') { await s.guard(); throw new Stop('denied', 'grantChanged'); }
    if (done === 'exists' || done === 'kept') { out.duplicates++; return; }
    if (done === 'added') out.added++; else out.updated++;
    if (r.holds.length) out.held++;
  };
  /** Null = gone. 'malformed' = an answer that can't be trusted. */
  const get = async (format: 'metadata' | 'full') => { try { return await ask(() => d.reader.message(id, format)); } catch (e) { if (e instanceof ReaderError && e.code === 'malformed') return 'malformed' as const; throw e; } };

  const meta = await get('metadata');
  if (meta === 'malformed') return later('malformed');
  if (!usable(meta)) { out.ignored++; return null; }
  const bare: ReceiptRecord = { ...s.scope, messageId: id, at: meta.at, kind: 'unknown', sourceId: null, holds: [], fields: null, facets: null, mailFp: null, attemptId: null };
  if (meta.labelIds.includes('SENT')) {
    // Outgoing mail counts only when it is a send Dispatch recorded itself. Its body is never read.
    const sent = d.sends.filter(x => x.messageId === id && x.attemptId.trim());
    if (sent.length !== 1) { out.ignored++; return later('unrecordedSend'); }
    await keep({ ...bare, kind: 'questionnaireAccepted', attemptId: sent[0].attemptId }); return null;
  }
  const first = checkSender(meta.payload, d.sources);
  if (first.state === 'notListed') { out.ignored++; return later('sender'); }
  if (first.state === 'unverified') { const x = await defer(later('sender')); await keep({ ...bare, holds: ['senderUnverified'] }); return x; }
  const m = await get('full');
  if (m === 'malformed') return later('malformed');
  if (!usable(m)) { out.ignored++; return null; }
  const second = checkSender(m.payload, d.sources);
  if (second.state !== 'verified' || second.source.id !== first.source.id) { const x = await defer(later('sender')); await keep({ ...bare, holds: ['senderUnverified'] }); return x; }
  const r = readMessage(m, second.source, s.scope, s.pin.writerNumbers, s.fp as Fingerprint);
  if (!r) { out.ignored++; return null; }
  const wait = r.holds.includes('wrongSource') ? await defer(later('sender')) : null;
  await keep(r);
  return wait;
}

/**
 * A person confirms that a gap was checked some other way. Names the exact gap, needs live consent, and is kept on record. Nothing
 * else closes one.
 */
export async function reconcileGap(d: Pick<SyncDeps, 'who' | 'grants' | 'store' | 'secret' | 'now'>, gap: Gap, proof: { by: string; evidenceRef: string }, cfg: Readonly<ReceiptsConfig> = RECEIPTS_OFF): Promise<'reconciled' | 'refused'> {
  if (cfg.enabled !== true || !proof.by.trim() || !proof.evidenceRef.trim()) return 'refused';
  try {
    const s = await openSession(d), saved = await stored(() => d.store.loadCursor(s.who));
    const same = (g: Gap) => g.from === gap.from && g.to === gap.to;
    // While a scan is unfinished there is nothing complete to compare against.
    if (!saved || saved.cursor.grantKey !== s.scope.grantKey || saved.cursor.pass || !saved.cursor.gaps.some(same)) return 'refused';
    await s.guard();
    const { gaps, reconciled } = saved.cursor;
    const next: Cursor = { ...saved.cursor, gaps: gaps.filter(g => !same(g)), reconciled: [...reconciled, { from: gap.from, to: gap.to, by: proof.by, evidenceRef: proof.evidenceRef, at: d.now() }] };
    return await stored(() => d.store.saveCursor(s.who, next, saved.version, s.pin)) === true ? 'reconciled' : 'refused';
  } catch { return 'refused'; }
}
