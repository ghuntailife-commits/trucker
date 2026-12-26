// The team feed (George, 2026-11-27): small news everyone on Dispatch sees, to feel connected. Leads assigned, sales
// with ALP, presentations with the no-sale reason, appointments booked. Each agent's own screen notices its new results
// and posts them; every screen shows new ones as a sage-green note in the bottom left and in Home's Recent card.
// Other agents' contacts are never named: the feed carries the contact's id only, and only its own agent's screen
// turns that into a name. Pure, tested in test/feed.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import type { NoSaleRecord, SaleRecord } from '../rules/results';
import { tagKind } from '../rules/tags';

export type FeedKind = 'leads' | 'sale' | 'presented' | 'booked' | 'social';
export interface FeedItem {
  id: string; at: number; agent: string; name: string; kind: FeedKind;
  n?: number; where?: string[]; alp?: number; reason?: string; contactId?: string;
  /** A sale already posted whose ALP changed because it was declined, or isn't any more: corrects the post, never a new one. */
  fix?: boolean;
  /** 'social' only: a like or comment on this agent's sale, shown as a note on their screen and never stored in the feed. */
  text?: string; sub?: string;
}

export interface Snap { contacts: Contact[]; log: LogEvent[]; sales: SaleRecord[]; noSales: NoSaleRecord[] }
export interface Seen { sales: Set<string>; noSales: Set<string>; booked: Set<string>; contacts: Set<string>; declined: Set<string> }

const sk = (s: { contactId: string; at: number }) => `${s.contactId}|${s.at}`;
const rk = (s: SaleRecord) => `${sk(s)}|${s.spouse ? 'spouse' : ''}`;
export function seenOf(s: Snap): Seen {
  return { sales: new Set(s.sales.map(sk)), declined: new Set(s.sales.filter(x => x.declined).map(rk)), noSales: new Set(s.noSales.map(sk)), contacts: new Set(s.contacts.map(c => c.id)),
    booked: new Set(s.log.filter(e => e.kind === 'Tag' && tagKind(e.tag) === 'scheduled').map(e => `${e.contactId}|${e.at}`)) };
}

/** What happened since the last look, as feed items for this agent. */
export function newItems(seen: Seen, s: Snap, agent: { id: string; name: string }, now: number): FeedItem[] {
  const out: FeedItem[] = [];
  const base = { agent: agent.id, name: agent.name };
  for (const x of s.sales) if (!x.spouse) {
    const isNew = !seen.sales.has(sk(x)), both = [x, ...s.sales.filter(y => y.spouse && y.contactId === x.contactId && y.at === x.at)];
    if (!isNew && !both.some(y => seen.declined.has(rk(y)) !== !!y.declined)) continue;
    out.push({ ...base, id: `sale:${agent.id}:${sk(x)}`, at: now, kind: 'sale', alp: Math.round(both.reduce((a, y) => a + (y.alp || 0), 0)), contactId: x.contactId, ...(isNew ? {} : { fix: true }) });
  }
  for (const x of s.noSales) if (!x.again && !seen.noSales.has(sk(x)))
    out.push({ ...base, id: `pres:${agent.id}:${sk(x)}`, at: now, kind: 'presented', reason: x.objections?.[0] || x.reason || '', contactId: x.contactId });
  // one booking per contact: a second "scheduled" result for the same person within 30 minutes (a fix, a move) isn't news
  const bookedAt = new Map<string, number[]>();
  for (const k of seen.booked) { const [c, at] = k.split('|'); (bookedAt.get(c) ?? bookedAt.set(c, []).get(c)!).push(Number(at)); }
  for (const e of s.log) if (e.kind === 'Tag' && tagKind(e.tag) === 'scheduled' && now - e.at < 3_600_000 && !seen.booked.has(`${e.contactId}|${e.at}`)) {
    const near = bookedAt.get(e.contactId) ?? [];
    if (near.some(t => Math.abs(t - e.at) < 30 * 60_000)) continue;
    bookedAt.set(e.contactId, [...near, e.at]);
    out.push({ ...base, id: `book:${agent.id}:${e.contactId}|${e.at}`, at: now, kind: 'booked', contactId: e.contactId });
  }
  const arrived = s.contacts.filter(c => !seen.contacts.has(c.id) && c.addedAt && now - c.addedAt < 30 * 60_000);
  if (arrived.length) {
    const where = [...new Set(arrived.map(c => c.list))];
    out.push({ ...base, id: `leads:${agent.id}:${arrived[0].id}:${arrived.length}`, at: now, kind: 'leads', n: arrived.length, where });
  }
  return out;
}

const places = (w: string[] = []) => (w.length <= 2 ? w.join(' and ') : `${w.slice(0, 2).join(', ')} and ${w.length - 2} more`);
const usd = (n = 0) => `$${n.toLocaleString('en-US')}`;

/** The words for one item. `me` = the viewer's agent id; `contact` names the viewer's own contact when known. */
export function feedText(f: FeedItem, me: string, contact?: string): { text: string; sub?: string; mine: boolean } {
  const mine = f.agent === me, who = mine ? 'You' : f.name, c = mine && contact ? ` · ${contact}` : '';
  switch (f.kind) {
    case 'leads': return { mine, text: `${f.n} Lead${f.n === 1 ? '' : 's'} Assigned${mine ? ' to you' : ` to ${f.name}`}!`, sub: mine ? `Find them in ${places(f.where)} (Contacts and Today)` : undefined };
    case 'sale': return { mine, text: `${who} made a sale!${f.alp ? ` ${usd(f.alp)} ALP` : ''}${c}` };
    case 'presented': return { mine, text: `${who} presented${c}. No sale yet`, sub: f.reason ? `Reason: ${f.reason}` : undefined };
    case 'booked': return { mine, text: `${who} booked an appointment${c}` };
    case 'social': return { mine: false, text: f.text ?? '', sub: f.sub };
  }
}

/** New posts go on top. A correction only changes the ALP of a post that is already there. */
export function addToFeed(have: FeedItem[], items: FeedItem[]): FeedItem[] {
  const ids = new Set(have.map(f => f.id)), fixes = new Map(items.filter(f => f.fix).map(f => [f.id, f.alp]));
  const add = items.filter(f => !f.fix && !ids.has(f.id));
  if (!add.length && !have.some(f => fixes.has(f.id) && fixes.get(f.id) !== f.alp)) return have;
  return [...add, ...have.map(f => (fixes.has(f.id) ? { ...f, alp: fixes.get(f.id) } : f))];
}

/** Keeps an agent's own feed part short: newest 100 from the last 14 days, one per id. */
export function trimFeed(items: FeedItem[], now: number): FeedItem[] {
  const seen = new Set<string>();
  return items.filter(f => now - f.at < 14 * 86_400_000).sort((a, b) => b.at - a.at).filter(f => (seen.has(f.id) ? false : (seen.add(f.id), true))).slice(0, 100);
}
