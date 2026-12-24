// Is this message really from ARC or Policy Issue? (T-030) Decided from the check Gmail itself recorded on arrival.
// A matching From address, display name, subject or label is never enough.
import type { Kind } from './types';
import { headersOf, type GmailPart } from './gmail';

/** An approved sender. The real addresses are not in the repository: they come from private configuration. */
export interface TrustedSource { id: string; address: string; dkimDomains: string[]; roles: Kind[] }
export type SenderCheck = { state: 'verified'; source: TrustedSource } | { state: 'unverified'; source: TrustedSource } | { state: 'notListed' };

/** Gmail's name for itself in Authentication-Results. */
const GMAIL = 'mx.google.com';

/**
 * Authentication-Results into statements of words. Comments are dropped and quoted text is kept as one opaque word, so a
 * sender can't smuggle "; dmarc=pass" in through a comment or a quoted return address. Null = not well formed.
 */
export function authStatements(value: string): string[][] | null {
  const out: string[][] = [[]];
  let word = '', depth = 0, quoted = false;
  const end = () => { if (word) out[out.length - 1].push(word); word = ''; };
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '\\' && (quoted || depth)) { i++; if (quoted) word += '?'; continue; }
    if (depth) { if (c === '(') depth++; else if (c === ')') depth--; continue; }
    if (c === '"') { quoted = !quoted; word += '"'; continue; }
    if (quoted) { word += c; continue; }
    if (c === '(') { end(); depth++; continue; }
    if (c === ')') return null;
    if (c === ';') { end(); out.push([]); continue; }
    if (/\s/.test(c)) { end(); continue; }
    word += c;
  }
  if (depth || quoted) return null;
  end();
  return out;
}

/** The single address in a From header, or null if there is any doubt. */
export function oneAddress(values: string[]): string | null {
  if (values.length !== 1) return null;
  const m = /^(?:[^<>]*<([^<>\s,;"]+@[^<>\s,;"@]+)>|([^<>\s,;"]+@[^<>\s,;"@]+))$/.exec(values[0].trim());
  const a = m?.[1] ?? m?.[2] ?? null;
  return a && /^[\x21-\x7e]+$/.test(a) ? a.toLowerCase() : null;
}

export function checkSender(payload: GmailPart, sources: TrustedSource[]): SenderCheck {
  const from = oneAddress(headersOf(payload, 'From'));
  const listed = from ? sources.filter(s => s.address.toLowerCase() === from) : [];
  if (listed.length !== 1) return { state: 'notListed' };
  const source = listed[0], no: SenderCheck = { state: 'unverified', source };
  const parsed = headersOf(payload, 'Authentication-Results').map(authStatements);
  if (parsed.some(p => !p)) return no;
  // Two results claiming to be Gmail's means one was put there by the sender.
  const ours = parsed.filter(p => p![0][0]?.toLowerCase() === GMAIL);
  if (ours.length !== 1) return no;
  const checks = ours[0]!.slice(1).filter(s => s.length).map(s => ({ method: s[0].toLowerCase(), props: s.slice(1).map(x => x.toLowerCase()) }));
  const dmarc = checks.filter(c => c.method.startsWith('dmarc='));
  if (dmarc.length !== 1 || dmarc[0].method !== 'dmarc=pass' || !dmarc[0].props.includes(`header.from=${from!.split('@')[1]}`)) return no;
  // DMARC can pass on the sending service alone, so the signature also has to be from a domain approved for this sender.
  const signed = checks.some(c => c.method === 'dkim=pass' && source.dkimDomains.some(d => c.props.some(p => p === `header.d=${d.toLowerCase()}` || (p.startsWith('header.i=') && p.endsWith(`@${d.toLowerCase()}`)))));
  return signed ? { state: 'verified', source } : no;
}
