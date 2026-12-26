// Likes and comments on the team's sales (George, 2026-11-30): the Live sales card on Home works like a small social
// feed. Each agent's own likes and comments are stored in their own part (kv dispatch-feed-social, owner "shared"),
// so two people reacting at once never overwrite each other. Pure, tested in test/social.test.ts.
import type { FeedItem } from './feed';

export interface SocialComment { id: string; item: string; text: string; at: number; /** A GIF from GIPHY or Tenor (George, 2026-11-30). */ gif?: string }
/** One agent's reactions. */
export interface Social { name: string; likes: string[]; comments: SocialComment[] }
export type SocialAction =
  | { do: 'like' | 'unlike'; item: string }
  | { do: 'comment'; item: string; text: string; id: string; gif?: string }
  | { do: 'uncomment'; id: string };

export const COMMENT_MAX = 280;
export const emptySocial = (name = ''): Social => ({ name, likes: [], comments: [] });

/** The agent's reactions after one action. Likes keep the newest 300, comments the newest 200. */
export function applySocial(mine: Social, a: SocialAction, now: number): Social {
  const s: Social = { name: mine.name, likes: [...(mine.likes ?? [])], comments: [...(mine.comments ?? [])] };
  if (a.do === 'like') { if (!s.likes.includes(a.item)) s.likes = [a.item, ...s.likes].slice(0, 300); }
  else if (a.do === 'unlike') s.likes = s.likes.filter(i => i !== a.item);
  else if (a.do === 'comment') {
    const text = a.text.replace(/\s+/g, ' ').trim().slice(0, COMMENT_MAX);
    const gif = a.gif ? gifUrl(a.gif) : null;
    if ((text || gif) && !s.comments.some(c => c.id === a.id)) s.comments = [{ id: a.id, item: a.item, text, at: now, ...(gif ? { gif } : {}) }, ...s.comments].slice(0, 200);
  } else if (a.do === 'uncomment') { const id = a.id; s.comments = s.comments.filter(c => c.id !== id); }
  return s;
}

export interface PostSocial { likes: { agent: string; name: string }[]; comments: { id: string; agent: string; name: string; text: string; at: number; gif?: string }[] }

/** Everyone's reactions, grouped by the feed item they are on. Comments oldest first, like a thread. */
export function socialByItem(parts: Record<string, Social>): Map<string, PostSocial> {
  const out = new Map<string, PostSocial>();
  const at = (item: string) => out.get(item) ?? out.set(item, { likes: [], comments: [] }).get(item)!;
  for (const [agent, s] of Object.entries(parts)) {
    for (const item of s?.likes ?? []) at(item).likes.push({ agent, name: s.name || agent });
    for (const c of s?.comments ?? []) at(c.item).comments.push({ id: c.id, agent, name: s.name || agent, text: c.text, at: c.at, ...(c.gif ? { gif: c.gif } : {}) });
  }
  for (const p of out.values()) { p.comments.sort((a, b) => a.at - b.at); p.likes.sort((a, b) => a.name.localeCompare(b.name)); }
  return out;
}

/** The sales in the feed, newest first. */
export const salesOf = (items: FeedItem[]) => items.filter(f => f.kind === 'sale').sort((a, b) => b.at - a.at);

/** "Liked by Dana", "Liked by you and Dana", "Liked by you, Dana and 2 others". */
export function likedBy(likes: { agent: string; name: string }[], me: string): string {
  if (!likes.length) return '';
  const names = [...likes.filter(l => l.agent === me).map(() => 'you'), ...likes.filter(l => l.agent !== me).map(l => l.name.split(' ')[0])];
  if (names.length <= 2) return `Liked by ${names.join(' and ')}`;
  const rest = names.length - 2;
  return `Liked by ${names[0]}, ${names[1]} and ${rest} other${rest === 1 ? '' : 's'}`;
}

const usd = (n = 0) => `$${Math.round(n).toLocaleString('en-US')}`;
/** Likes and comments by other people on this agent's sales that this browser has not shown yet, as notes for the seller
 * (George, 2026-11-30). `seen` = keys already shown; null on the first look, when nothing is announced. Returns every key now present. */
export function newReactions(parts: Record<string, Social>, me: string, mySales: FeedItem[], seen: Set<string> | null, now: number): { keys: string[]; notes: FeedItem[] } {
  const mine = new Map(mySales.filter(f => f.kind === 'sale' && f.agent === me).map(f => [f.id, f]));
  const keys: string[] = [], notes: FeedItem[] = [];
  for (const [agent, s] of Object.entries(parts)) {
    if (agent === me) continue;
    const first = (s?.name || agent).split(' ')[0];
    for (const item of s?.likes ?? []) {
      const sale = mine.get(item); if (!sale) continue;
      const k = `like:${agent}:${item}`; keys.push(k);
      if (seen && !seen.has(k)) notes.push({ id: k, at: now, agent, name: s.name || agent, kind: 'social', text: `${first} liked your ${sale.alp ? `${usd(sale.alp)} ` : ''}sale` });
    }
    for (const c of s?.comments ?? []) {
      const sale = mine.get(c.item); if (!sale) continue;
      const k = `c:${c.id}`; keys.push(k);
      if (seen && !seen.has(k)) notes.push({ id: k, at: c.at, agent, name: s.name || agent, kind: 'social', text: `${first} commented on your ${sale.alp ? `${usd(sale.alp)} ` : ''}sale`, sub: c.text ? (c.text.length > 90 ? `${c.text.slice(0, 90)}…` : c.text) : c.gif ? 'Sent a GIF' : '' });
    }
  }
  return { keys, notes: notes.slice(0, 4) };
}

/** A GIF address that is safe to show: an image on GIPHY's or Tenor's own servers, over https. A GIPHY page link
 *  ("giphy.com/gifs/party-abc123") becomes its GIF. Anything else is refused (null). */
export function gifUrl(u: string): string | null {
  let url: URL;
  try { url = new URL(u.trim()); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const page = /^(www\.)?giphy\.com$/.test(host) && url.pathname.match(/^\/(?:gifs|stickers)\/(?:[\w-]*-)?([A-Za-z0-9]{6,})\/?$/);
  if (page) return `https://media.giphy.com/media/${page[1]}/giphy.gif`;
  if (/^(media\d*|i)\.giphy\.com$/.test(host) && /\.(gif|webp)$/i.test(url.pathname)) return `https://${host}${url.pathname}`;
  if (/^media\d*\.tenor\.com$/.test(host) && /\.(gif|webp)$/i.test(url.pathname)) return `https://${host}${url.pathname}`;
  return null;
}
