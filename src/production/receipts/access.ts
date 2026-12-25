// Who may read which mailbox for receipts (T-030), and the fingerprints that replace form values.
import { createHmac } from 'node:crypto';
import type { Field, FormFields, Scope, StoredField, StoredFields } from './types';
import { FIELDS } from './types';

export const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

/** Off unless a caller passes `enabled: true`. There is no environment variable or setting that turns it on. */
export interface ReceiptsConfig {
  enabled: boolean;
  pageSize: number; maxPages: number;
  /** PROPOSED. How far back the first scan looks, and the most a scan looks back after Gmail's history expires. */
  firstDays: number; resyncDays: number;
}
export const RECEIPTS_OFF: Readonly<ReceiptsConfig> = Object.freeze({ enabled: false, pageSize: 50, maxPages: 5, firstDays: 14, resyncDays: 30 });

/** One agent's separate consent for one mailbox and one label. Never the Calendar / Drive / send connection. */
export interface MailboxGrant extends Scope {
  purpose: 'production-receipts';
  /** Goes up by one whenever anything about the consent changes, including a reconnect. */
  version: number;
  /** The mailbox's address, checked against Gmail's own profile before anything is read. */
  address: string;
  /** Limits what is looked at. It is a filter, not permission: the consent itself covers the whole mailbox. */
  labelId: string;
  scopes: string[];
  /** Writing agent numbers this agent may see. Text: leading zeros count. */
  writerNumbers: string[];
  grantedAt: number; expiresAt: number | null; revokedAt: number | null;
}
export type Denied = 'noGrant' | 'ambiguousGrant' | 'revoked' | 'expired' | 'wrongConsent' | 'noWriters' | 'noLabel' | 'noVersion' | 'grantChanged';
export type Access = { ok: true; grant: MailboxGrant } | { ok: false; reason: Denied };

/** `who` has to come from the signed-in session on the server, never from the request body or a message. */
export function checkAccess(who: Scope, grants: MailboxGrant[], now: number): Access {
  const no = (reason: Denied): Access => ({ ok: false, reason });
  const mine = grants.filter(g => g.agentId === who.agentId && g.mailboxId === who.mailboxId && g.purpose === 'production-receipts');
  if (!mine.length) return no('noGrant');
  const live = mine.filter(g => g.revokedAt == null);
  if (!live.length) return no('revoked');
  if (live.length > 1) return no('ambiguousGrant');
  const g = live[0];
  if (g.grantedAt > now || (g.expiresAt != null && g.expiresAt <= now)) return no('expired');
  // Exactly the read scope. A consent that can also send (or a send-only one) is refused, so the two never merge.
  if (g.scopes.length !== 1 || g.scopes[0] !== READ_SCOPE) return no('wrongConsent');
  if (!Number.isInteger(g.version) || g.version < 1) return no('noVersion');
  if (!g.writerNumbers.some(w => w.trim())) return no('noWriters');
  // System labels like INBOX would mean reading the whole mailbox.
  if (!g.labelId.trim() || /^[A-Z_]+$/.test(g.labelId)) return no('noLabel');
  return { ok: true, grant: g };
}

/** Everything a run is allowed to rely on, fixed when it starts. */
export interface Pin extends Scope { version: number; address: string; labelId: string; writerNumbers: string[] }
export const pinOf = (g: MailboxGrant): Pin => ({ agentId: g.agentId, mailboxId: g.mailboxId, version: g.version, address: g.address.trim().toLowerCase(), labelId: g.labelId,
  writerNumbers: [...new Set(g.writerNumbers.map(w => w.trim().toUpperCase()).filter(Boolean))].sort() });
const samePin = (a: Pin, b: Pin) => JSON.stringify(a) === JSON.stringify(b);
/** Is the consent this run started with still exactly the live one? */
export function checkPin(pin: Pin, grants: MailboxGrant[], now: number): Access {
  const a = checkAccess(pin, grants, now);
  return a.ok && !samePin(pinOf(a.grant), pin) ? { ok: false, reason: 'grantChanged' } : a;
}
/** For the store: call this in the same transaction as every write. */
export const stillAllowed = (pin: Pin, grants: MailboxGrant[], now: number) => checkPin(pin, grants, now).ok;

export type Fingerprint = (name: Field | 'mail' | 'grant' | 'sources', value: string) => string;
/** Keyed per agent, so two agents' records can't be compared with each other. The secret stays on the server. */
export function fingerprinter(secret: Uint8Array, agentId: string): Fingerprint {
  if (secret.length < 32) throw new Error('RECEIPTS_SECRET_TOO_SHORT');
  const key = createHmac('sha256', secret).update(JSON.stringify(['receipts-v1', agentId])).digest();
  return (name, value) => createHmac('sha256', key).update(JSON.stringify([name, value])).digest('hex');
}
/** Stored instead of the consent itself, so no address or writer number is kept with the records. */
export const grantKeyOf = (pin: Pin, fp: Fingerprint) => fp('grant', JSON.stringify(pin));

/** Whose review list it is, and which consents are live right now. */
export interface Viewer { agentId: string; grantKeys: string[] }
export function viewerFor(agentId: string, grants: MailboxGrant[], secret: Uint8Array, now: number): Viewer {
  const fp = fingerprinter(secret, agentId), boxes = [...new Set(grants.filter(g => g.agentId === agentId).map(g => g.mailboxId))];
  return { agentId, grantKeys: boxes.flatMap(mailboxId => { const a = checkAccess({ agentId, mailboxId }, grants, now); return a.ok ? [grantKeyOf(pinOf(a.grant), fp)] : []; }) };
}
export const storeFields = (f: FormFields, fp: Fingerprint): StoredFields =>
  Object.fromEntries(FIELDS.map(k => { const r = f[k]; return [k, (r.ok ? { fp: fp(k, r.value) } : { problem: r.problem }) as StoredField]; })) as StoredFields;
