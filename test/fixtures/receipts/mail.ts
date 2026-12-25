// Fictional mail and a pretend Gmail for the receipts tests (T-030). Every name, number and address here is invented.
import type { MailboxGrant } from '../../../src/production/receipts/access';
import { READ_SCOPE, stillAllowed, viewerFor, type Pin } from '../../../src/production/receipts/access';
import type { GmailGet, GmailHeader, GmailPart, Query } from '../../../src/production/receipts/gmail';
import type { TrustedSource } from '../../../src/production/receipts/sender';
import type { Cursor, ReceiptStore } from '../../../src/production/receipts/sync';
import type { GrantScope, ReceiptRecord, Scope } from '../../../src/production/receipts/types';

export const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 11, 24, 18);
export const SECRET = new Uint8Array(32).fill(7);
export const LABEL = 'Label_receipts';
export const WHO: Scope = { agentId: 'agent-a', mailboxId: 'box-1' };

export const ARC = 'forms@arc.example', PI = 'policyissue@carrier.example';
export const SOURCES: TrustedSource[] = [
  { id: 'arc-forms', address: ARC, dkimDomains: ['arc.example'], roles: ['deliveryCopy', 'reopenRequest'] },
  { id: 'policy-issue', address: PI, dkimDomains: ['carrier.example'], roles: ['policyIssueReply', 'acknowledgment'] },
];
export const grant = (o: Partial<MailboxGrant> = {}): MailboxGrant => ({ ...WHO, version: 1, purpose: 'production-receipts', address: 'agent.a@mail.example', labelId: LABEL,
  scopes: [READ_SCOPE], writerNumbers: ['0A417'], grantedAt: NOW - 90 * DAY, expiresAt: null, revokedAt: null, ...o });

/** What agent-a may see: one live consent for box-1 and one for box-2. */
export const BOXES = [grant(), grant({ mailboxId: 'box-2' })];
export const viewer = (agentId = 'agent-a', grants: MailboxGrant[] = BOXES) => viewerFor(agentId, grants, SECRET, NOW);

export const LABELS = { policy: 'Policy Number', agent: 'Agent Number', insured: 'Insured', type: 'Request Type', date: 'Call Date', time: 'Call Time', cod: 'C.O.D. Amount', recode: 'Recode', advance: 'Advance', billing: 'Billing Change' };
export type FormValues = Record<keyof typeof LABELS, string>;
export const FORM: FormValues = { policy: '00123456', agent: '0A417', insured: 'Testa Sample', type: 'C.O.D. AND Signed Amendment', date: '12/18/2026', time: '2:05 PM', cod: '$1,084.20', recode: 'No', advance: 'Yes', billing: 'No' };
export const TITLE = 'Submission of Delivery Requirements';

const rows = (v: Partial<FormValues>) => (Object.keys(LABELS) as (keyof FormValues)[]).filter(k => v[k] !== undefined).map(k => [LABELS[k], v[k]!] as const);
export const formText = (v: Partial<FormValues> = FORM) => [TITLE, '', ...rows(v).map(([l, x]) => `${l}: ${x}`), 'Bank Account: FICTIONAL-BANK-998877'].join('\n');
export const formHtml = (v: Partial<FormValues> = FORM) => `<h2>${TITLE}</h2><table>${rows(v).map(([l, x]) => `<tr><td><p>${l}:</p></td><td><p>${x}</p></td></tr>`).join('')}<tr><td>Bank Account:</td><td>FICTIONAL-BANK-998877</td></tr></table>`;
export const quoteText = (s: string) => s.split('\n').map(l => `> ${l}`).join('\n');

export interface Mail { id: string; at: number; labelIds: string[]; payload: GmailPart }
export interface MailOptions { from?: string; subject?: string; text?: string | null; html?: string | null; headers?: GmailHeader[]; auth?: string[]; labels?: string[]; at?: number; messageId?: string; extraParts?: GmailPart[] }
export const b64 = (s: string | Buffer) => Buffer.from(s as string).toString('base64url');
export const part = (mimeType: string, body: string, headers: GmailHeader[] = []): GmailPart => ({ mimeType, filename: '', headers: [{ name: 'Content-Type', value: `${mimeType}; charset="UTF-8"` }, ...headers], body: { size: body.length, data: b64(body) } });
export const authFor = (from: string, o: { dkim?: string; dmarc?: string; d?: string } = {}) => {
  const domain = from.split('@')[1];
  return `mx.google.com; dkim=${o.dkim ?? 'pass'} header.i=@${o.d ?? domain} header.s=s1 header.b=AbC; spf=pass (google.com: domain of ${from} designates 192.0.2.4 as permitted sender) smtp.mailfrom=${from}; dmarc=${o.dmarc ?? 'pass'} (p=REJECT sp=REJECT dis=NONE) header.from=${domain}`;
};
export function mail(id: string, o: MailOptions = {}): Mail {
  const from = o.from ?? ARC, address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  const parts = [...(o.text != null ? [part('text/plain', o.text)] : []), ...(o.html != null ? [part('text/html', o.html)] : [])];
  return { id, at: o.at ?? NOW - 3 * DAY, labelIds: o.labels ?? [LABEL, 'INBOX'], payload: { mimeType: 'multipart/mixed', filename: '', body: { size: 0 },
    headers: [...(o.auth ?? [authFor(address)]).map(value => ({ name: 'Authentication-Results', value })), { name: 'From', value: from }, { name: 'To', value: 'agent.a@mail.example' },
      { name: 'Subject', value: o.subject ?? `${TITLE} - ${FORM.policy}` }, { name: 'Message-ID', value: o.messageId ?? `<${id}@mail.example>` }, ...(o.headers ?? [])],
    parts: [{ mimeType: 'multipart/alternative', filename: '', body: { size: 0 }, parts }, ...(o.extraParts ?? [])] } };
}
export const copy = (id: string, v: Partial<FormValues> = FORM, o: MailOptions = {}) => mail(id, { text: formText(v), html: formHtml(v), subject: `${TITLE} - ${v.policy ?? FORM.policy}`, ...o });
/** A Policy Issue reply that quotes the form, on its own unrelated thread. */
export const reply = (id: string, says: string, v: Partial<FormValues> = FORM, o: MailOptions = {}) => mail(id, { from: `Policy Issue <${PI}>`, at: NOW - 2 * DAY, subject: `RE: ${TITLE} - ${v.policy ?? FORM.policy}`,
  text: `${says}\n\nOn Fri, Dec 18, 2026 at 3:00 PM ARC Forms <${ARC}> wrote:\n${quoteText(formText(v))}`,
  html: `<div>${says.split('\n').join('<br>')}</div><div class="gmail_quote"><div>On Fri, Dec 18, 2026 at 3:00 PM ARC Forms &lt;${ARC}&gt; wrote:</div><blockquote>${formHtml(v)}</blockquote></div>`, ...o });

/** Gmail's four read endpoints over a list of fictional mail, with ways to break it. */
export class FakeGmail {
  mail: Mail[] = []; log: { path: string; query: Query }[] = [];
  history: { at: number; id: string; how: 'messagesAdded' | 'labelsAdded' }[] = [];
  position = 1000; oldest = 0; address = 'agent.a@mail.example';
  /** Runs before each call. Return a status to answer with it, or throw. */
  before: (path: string, query: Query) => number | void = () => {};
  /** Replaces a good answer, for malformed-answer tests. */
  answer: (path: string, query: Query, json: unknown) => unknown = (_p, _q, json) => json;
  constructor(...mail: Mail[]) { this.mail = mail; }
  arrive(m: Mail, how: 'messagesAdded' | 'labelsAdded' = 'messagesAdded') { this.mail.push(m); this.history.push({ at: ++this.position, id: m.id, how }); }
  get: GmailGet = async (path, query) => {
    this.log.push({ path, query });
    const status = this.before(path, query);
    if (status) return { status, json: { error: { message: 'SECRET-IN-ERROR agent.a@mail.example' } } };
    const ok = (json: unknown) => ({ status: 200, json: this.answer(path, query, json) });
    if (path === 'profile') return ok({ emailAddress: this.address, historyId: String(this.position), messagesTotal: this.mail.length });
    const size = Number(query.maxResults), from = Number(String(query.pageToken ?? 'p0').slice(1));
    if (path === 'messages') {
      const after = Number(/after:(\d+)/.exec(String(query.q))![1]) * 1000, all = this.mail.filter(m => m.at >= after && (query.labelIds as string[]).every(l => m.labelIds.includes(l))).sort((a, b) => b.at - a.at);
      return ok({ messages: all.slice(from, from + size).map(m => ({ id: m.id, threadId: `thread-of-${m.id}` })), ...(from + size < all.length ? { nextPageToken: `p${from + size}` } : {}) });
    }
    if (path === 'history') {
      if (Number(query.startHistoryId) < this.oldest) return { status: 404, json: {} };
      const all = this.history.filter(h => h.at > Number(query.startHistoryId));
      return ok({ history: all.slice(from, from + size).map(h => ({ id: String(h.at), messages: [{ id: 'not-this-field' }], [h.how]: [{ message: { id: h.id, threadId: `thread-of-${h.id}` } }] })), historyId: String(this.position), ...(from + size < all.length ? { nextPageToken: `p${from + size}` } : {}) });
    }
    const m = this.mail.find(x => path === `messages/${x.id}`);
    if (!m) return { status: 404, json: {} };
    const base = { id: m.id, threadId: `thread-of-${m.id}`, labelIds: m.labelIds, internalDate: String(m.at), snippet: 'SNIPPET', historyId: '1' };
    if (query.format === 'metadata') return ok({ ...base, payload: { mimeType: m.payload.mimeType, headers: m.payload.headers!.filter(h => (query.metadataHeaders as string[]).some(n => n.toLowerCase() === h.name.toLowerCase())) } });
    return ok({ ...base, payload: m.payload });
  };
  bodiesRead = () => this.log.filter(l => l.query.format === 'full').map(l => l.path.slice('messages/'.length));
}

/** A pretend private store. Real storage is not built. Checks the consent in the same step as each write, as a real one must. */
export class FakeStore implements ReceiptStore {
  rows = new Map<string, ReceiptRecord>(); cursors = new Map<string, { cursor: Cursor; version: number }>();
  failAdd = 0; failCursor = 0;
  /** The consents as they are at the moment of writing. Null = not checked. */
  grants: (() => MailboxGrant[]) | null = null;
  /** Runs just before a write, after every check outside the store. */
  beforeWrite: () => void = () => {};
  private key = (s: Scope, id = '') => JSON.stringify([s.agentId, s.mailboxId, (s as GrantScope).grantKey ?? '', id]);
  private box = (s: Scope) => JSON.stringify([s.agentId, s.mailboxId]);
  private refused(pin?: Pin) { this.beforeWrite(); return !!this.grants && !!pin && !stillAllowed(pin, this.grants(), NOW); }
  async loadCursor(s: Scope) { return structuredClone(this.cursors.get(this.box(s)) ?? null); }
  async saveCursor(s: Scope, cursor: Cursor, version: number, pin?: Pin) {
    if (this.failCursor && !--this.failCursor) throw new Error('row (00123456, Testa Sample) failed');
    if (this.refused(pin)) return 'denied' as const;
    if ((this.cursors.get(this.box(s))?.version ?? 0) !== version) return false;
    this.cursors.set(this.box(s), structuredClone({ cursor, version: version + 1 })); return true;
  }
  async has(s: Scope, id: string) { return this.rows.has(this.key(s, id)); }
  async add(s: Scope, r: ReceiptRecord, pin?: Pin) {
    if (this.failAdd && !--this.failAdd) throw new Error('row (00123456, Testa Sample) failed');
    if (this.refused(pin)) return 'denied' as const;
    if (this.rows.has(this.key(s, r.messageId))) return 'exists' as const;
    this.rows.set(this.key(s, r.messageId), structuredClone(r)); return 'added' as const;
  }
  async replace(s: Scope, r: ReceiptRecord, pin?: Pin) {
    if (this.refused(pin)) return 'denied' as const;
    const old = this.rows.get(this.key(s, r.messageId));
    if (!old || !old.holds.some(h => h === 'senderUnverified' || h === 'wrongSource')) return 'kept' as const;
    this.rows.set(this.key(s, r.messageId), structuredClone(r)); return 'replaced' as const;
  }
  all = () => [...this.rows.values()];
  get = (id: string) => this.all().find(r => r.messageId === id);
  cursor = () => this.cursors.values().next().value!.cursor;
}
