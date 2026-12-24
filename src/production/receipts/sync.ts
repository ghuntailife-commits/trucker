// Finds new receipt mail in one approved mailbox and saves what it learns (T-030). Safe to stop anywhere and run again.
// Returns counts and codes only. It takes no logger, so nothing from a message can reach a log.
import { checkAccess, fingerprinter, RECEIPTS_OFF, type Access, type Denied, type MailboxGrant, type ReceiptsConfig } from './access';
import { ReaderError, type GmailMessage, type GmailReader, type ReaderCode } from './gmail';
import { readMessage } from './read';
import { checkSender, type TrustedSource } from './sender';
import type { ReceiptRecord, Scope } from './types';

/** A scan that is under way. Saved after every finished page. */
export type Pass =
  | { type: 'full'; anchor: string; after: number; pageToken: string | null; startedAt: number }
  | { type: 'history'; start: string; end: string | null; pageToken: string | null; startedAt: number };
export interface Cursor {
  labelId: string;
  /** Everything up to here has been read and saved. Moves only when a whole pass is finished. */
  historyId: string | null; completedAt: number | null;
  pass: Pass | null;
  /** Time no scan could cover. Kept until a person deals with it. */
  gaps: { from: number; to: number }[];
}

/** Private storage. No real one exists yet. Every call has to be limited to the scope it is given. */
export interface ReceiptStore {
  loadCursor(s: Scope): Promise<{ cursor: Cursor; version: number } | null>;
  /** Saves only if the stored version is still `version` (0 = none yet). False = another run got there first. */
  saveCursor(s: Scope, cursor: Cursor, version: number): Promise<boolean>;
  has(s: Scope, messageId: string): Promise<boolean>;
  /** Saves once per scope and message. Must be durable before it returns. */
  add(s: Scope, r: ReceiptRecord): Promise<'added' | 'exists'>;
}

/** A questionnaire Dispatch sent, with the ID Gmail returned. */
export interface AcceptedSend { attemptId: string; messageId: string }
export interface SyncDeps {
  who: Scope;
  /** Read again before every page, body and save, so taking consent away stops a run half way. */
  grants: () => Promise<MailboxGrant[]>;
  reader: GmailReader; store: ReceiptStore; sources: TrustedSource[]; sends: AcceptedSend[];
  secret: Uint8Array; now: () => number;
}
export interface SyncReport {
  status: 'off' | 'denied' | 'wrongMailbox' | 'done' | 'more' | 'interrupted' | 'busyElsewhere';
  reason: Denied | ReaderCode | 'storage' | null;
  pages: number; seen: number; added: number; duplicates: number; ignored: number; held: number; resynced: boolean; gap: boolean;
}

const DAY = 86_400_000;
class Stop extends Error { constructor(readonly status: SyncReport['status'], readonly reason: SyncReport['reason']) { super(status); } }

export async function syncReceipts(d: SyncDeps, cfg: Readonly<ReceiptsConfig> = RECEIPTS_OFF): Promise<SyncReport> {
  const out: SyncReport = { status: 'off', reason: null, pages: 0, seen: 0, added: 0, duplicates: 0, ignored: 0, held: 0, resynced: false, gap: false };
  if (cfg.enabled !== true) return out;
  const scope: Scope = { agentId: d.who.agentId, mailboxId: d.who.mailboxId };
  const allowed = async (): Promise<MailboxGrant> => {
    const a: Access = checkAccess(scope, await stored(d.grants), d.now());
    if (!a.ok) throw new Stop('denied', a.reason);
    return a.grant;
  };
  try {
    await run(d, cfg, scope, allowed, out);
    return out;
  } catch (e) {
    if (e instanceof Stop) return { ...out, status: e.status, reason: e.reason };
    return { ...out, status: 'interrupted', reason: e instanceof ReaderError ? e.code : 'failed' };
  }
}
/** Storage errors can quote a row, so only the fact that it failed is passed on. */
async function stored<T>(f: () => Promise<T>): Promise<T> { try { return await f(); } catch { throw new Stop('interrupted', 'storage'); } }

async function run(d: SyncDeps, cfg: Readonly<ReceiptsConfig>, scope: Scope, allowed: () => Promise<MailboxGrant>, out: SyncReport) {
  const grant = await allowed(), { labelId } = grant;
  const profile = await d.reader.profile();
  if (profile.address !== grant.address.trim().toLowerCase()) throw new Stop('wrongMailbox', null);
  const saved = await stored(() => d.store.loadCursor(scope));
  let version = saved?.version ?? 0;
  // A different label is a different question, so it starts over. Messages already saved are still skipped.
  let cur: Cursor = saved && saved.cursor.labelId === labelId ? saved.cursor : { labelId, historyId: null, completedAt: null, pass: null, gaps: saved?.cursor.gaps ?? [] };
  const save = async (next: Cursor) => {
    if (!await stored(() => d.store.saveCursor(scope, next, version))) throw new Stop('busyElsewhere', null);
    version++; cur = next;
  };
  // The mailbox position is taken before the first page, so mail arriving during the scan is picked up next time.
  const full = (anchor: string, after: number): Pass => ({ type: 'full', anchor, after, pageToken: null, startedAt: d.now() });
  if (!cur.pass) {
    await save({ ...cur, pass: cur.historyId ? { type: 'history', start: cur.historyId, end: null, pageToken: null, startedAt: d.now() } : full(profile.historyId, d.now() - cfg.firstDays * DAY) });
  }
  let retriedPage = false;
  while (out.pages < cfg.maxPages) {
    const pass = cur.pass!;
    if ((await allowed()).labelId !== labelId) throw new Stop('interrupted', null);
    let page: { ids: string[]; nextPageToken: string | null; historyId?: string };
    try {
      page = pass.type === 'full' ? await d.reader.list({ labelId, after: pass.after, pageSize: cfg.pageSize, pageToken: pass.pageToken })
        : await d.reader.history({ labelId, start: pass.start, pageSize: cfg.pageSize, pageToken: pass.pageToken });
    } catch (e) {
      const code = e instanceof ReaderError ? e.code : null;
      if (code === 'historyExpired' && pass.type === 'history') {
        // Gmail dropped the history. Look again from a day before the last finished pass, up to the limit, and own up to any gap.
        const last = cur.completedAt ?? 0, floor = d.now() - cfg.resyncDays * DAY, gap = last < floor;
        out.resynced = true; out.gap ||= gap;
        await save({ ...cur, pass: full(profile.historyId, Math.max(last - DAY, floor)), gaps: gap ? [...cur.gaps, { from: last, to: floor }] : cur.gaps });
        continue;
      }
      // A saved page token can go stale between runs. Start this pass again once.
      if (code === 'badPage' && !retriedPage) { retriedPage = true; await save({ ...cur, pass: { ...pass, pageToken: null } }); continue; }
      throw e;
    }
    out.pages++;
    for (const id of page.ids) await one(d, id, labelId, pass.type === 'full' ? pass.after : null, scope, allowed, out);
    // The first page's position is used, never a later one: mail between the two would be missed.
    const end = pass.type === 'full' ? pass.anchor : pass.end ?? page.historyId!;
    if (page.nextPageToken) { await save({ ...cur, pass: pass.type === 'full' ? { ...pass, pageToken: page.nextPageToken } : { ...pass, end, pageToken: page.nextPageToken } }); continue; }
    await save({ ...cur, historyId: end, completedAt: pass.startedAt, pass: null });
    out.status = 'done';
    return;
  }
  out.status = 'more';
}

/** Headers first. The body is read only for an approved, verified sender inside the label and time window. */
async function one(d: SyncDeps, id: string, labelId: string, after: number | null, scope: Scope, allowed: () => Promise<MailboxGrant>, out: SyncReport) {
  out.seen++;
  if (await stored(() => d.store.has(scope, id))) { out.duplicates++; return; }
  const usable = (m: GmailMessage | null): m is GmailMessage => !!m && m.labelIds.includes(labelId) && !m.labelIds.some(l => l === 'SPAM' || l === 'TRASH' || l === 'DRAFT') && (after == null || m.at >= after);
  const keep = async (r: ReceiptRecord) => {
    await allowed();
    if (await stored(() => d.store.add(scope, r)) === 'exists') { out.duplicates++; return; }
    out.added++; if (r.holds.length) out.held++;
  };
  const meta = await d.reader.message(id, 'metadata');
  if (!usable(meta)) { out.ignored++; return; }
  const bare: ReceiptRecord = { ...scope, messageId: id, at: meta.at, kind: 'unknown', sourceId: null, holds: [], fields: null, facets: null, mailFp: null, attemptId: null };
  if (meta.labelIds.includes('SENT')) {
    // Outgoing mail counts only when it is a send Dispatch recorded itself. Its body is never read.
    const sent = d.sends.filter(s => s.messageId === id && s.attemptId.trim());
    if (sent.length === 1) await keep({ ...bare, kind: 'questionnaireAccepted', attemptId: sent[0].attemptId }); else out.ignored++;
    return;
  }
  const first = checkSender(meta.payload, d.sources);
  if (first.state === 'notListed') { out.ignored++; return; }
  if (first.state === 'unverified') { await keep({ ...bare, holds: ['senderUnverified'] }); return; }
  await allowed();
  const m = await d.reader.message(id, 'full');
  if (!usable(m)) { out.ignored++; return; }
  const again = checkSender(m.payload, d.sources);
  if (again.state !== 'verified' || again.source.id !== first.source.id) { await keep({ ...bare, holds: ['senderUnverified'] }); return; }
  const { writerNumbers } = await allowed();
  const r = readMessage(m, again.source, scope, writerNumbers, fingerprinter(d.secret, scope.agentId));
  if (r) await keep(r); else out.ignored++;
}
