// The only four Gmail calls receipts may make (T-030). All reads. The caller injects `get`, so there is no token, URL or
// network code here. There is deliberately no send, modify, watch, attachment or raw-message call.

export interface GmailHeader { name: string; value: string }
export interface GmailPart { mimeType?: string; filename?: string; headers?: GmailHeader[]; body?: { attachmentId?: string; data?: string; size?: number }; parts?: GmailPart[] }
export interface GmailMessage { id: string; labelIds: string[]; at: number; payload: GmailPart }
export interface Page { ids: string[]; nextPageToken: string | null }
export interface GmailReader {
  profile(): Promise<{ address: string; historyId: string }>;
  list(o: { labelId: string; after: number; pageSize: number; pageToken: string | null }): Promise<Page>;
  history(o: { labelId: string; start: string; pageSize: number; pageToken: string | null }): Promise<Page & { historyId: string }>;
  /** Null = the message no longer exists. */
  message(id: string, format: 'metadata' | 'full'): Promise<GmailMessage | null>;
}
export type ReaderCode = 'busy' | 'denied' | 'historyExpired' | 'badPage' | 'malformed' | 'failed';
/** Carries a code only. Gmail's own error text can quote a search or an address, so it is dropped here. */
export class ReaderError extends Error { constructor(readonly code: ReaderCode) { super(code); this.name = 'ReaderError'; } }

export type Query = Record<string, string | string[]>;
/** One authorized GET under https://gmail.googleapis.com/gmail/v1/users/me/. The real one is not written yet. */
export type GmailGet = (path: string, query: Query) => Promise<{ status: number; json: unknown }>;

/** Everything the first look needs. The body is not requested. */
export const META_HEADERS = ['From', 'Sender', 'To', 'Cc', 'Subject', 'Message-ID', 'Authentication-Results', 'Auto-Submitted'];

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === 'object' && !Array.isArray(x) ? x as Obj : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown) => (typeof x === 'string' && x ? x : null);
const need = (x: unknown): string => { const s = str(x); if (!s) throw new ReaderError('malformed'); return s; };

export function gmailReader(get: GmailGet): GmailReader {
  async function call(path: string, query: Query, on404: ReaderCode | null): Promise<Obj | null> {
    let r: Awaited<ReturnType<GmailGet>>;
    try { r = await get(path, query); } catch { throw new ReaderError('failed'); }
    if (r.status >= 200 && r.status < 300) return obj(r.json);
    if (r.status === 404) { if (on404) throw new ReaderError(on404); return null; }
    if (r.status === 400 && query.pageToken) throw new ReaderError('badPage');
    if (r.status === 429 || r.status >= 500) throw new ReaderError('busy');
    throw new ReaderError(r.status === 401 || r.status === 403 ? 'denied' : 'failed');
  }
  const paged = (pageToken: string | null): Query => (pageToken ? { pageToken } : {});
  return {
    async profile() {
      const j = await call('profile', {}, 'failed');
      return { address: need(j!.emailAddress).toLowerCase(), historyId: need(j!.historyId) };
    },
    async list({ labelId, after, pageSize, pageToken }) {
      const j = await call('messages', { labelIds: [labelId], q: `after:${Math.floor(after / 1000)}`, maxResults: String(pageSize), includeSpamTrash: 'false', ...paged(pageToken) }, 'failed');
      return { ids: arr(j!.messages).map(m => need(obj(m).id)), nextPageToken: str(j!.nextPageToken) };
    },
    async history({ labelId, start, pageSize, pageToken }) {
      const j = await call('history', { labelId, startHistoryId: start, historyTypes: ['messageAdded', 'labelAdded'], maxResults: String(pageSize), ...paged(pageToken) }, 'historyExpired');
      const ids = arr(j!.history).flatMap(h => [...arr(obj(h).messagesAdded), ...arr(obj(h).labelsAdded)]).map(x => need(obj(obj(x).message).id));
      return { ids: [...new Set(ids)], nextPageToken: str(j!.nextPageToken), historyId: need(j!.historyId) };
    },
    async message(id, format) {
      const j = await call(`messages/${encodeURIComponent(id)}`, format === 'full' ? { format } : { format, metadataHeaders: META_HEADERS }, null);
      if (!j) return null;
      const at = Number(j.internalDate);
      if (j.id !== id || !Number.isFinite(at) || at <= 0) throw new ReaderError('malformed');
      return { id, at, labelIds: arr(j.labelIds).filter((x): x is string => typeof x === 'string'), payload: obj(j.payload) as GmailPart };
    },
  };
}

export const headersOf = (p: GmailPart, name: string): string[] =>
  arr(p.headers).map(obj).filter(h => typeof h.name === 'string' && typeof h.value === 'string' && h.name.toLowerCase() === name.toLowerCase()).map(h => h.value as string);
