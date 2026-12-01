// Likes and comments on the team's sales (George, 2026-11-30): the Live sales card on Home works like a small social
// feed. Each agent's own likes and comments are stored in their own part (kv dispatch-feed-social, owner "shared"),
// so two people reacting at once never overwrite each other. Pure, tested in test/social.test.ts.
import type { FeedItem } from './feed';

export interface SocialComment { id: string; item: string; text: string; at: number }
/** One agent's reactions. */
export interface Social { name: string; likes: string[]; comments: SocialComment[] }
export type SocialAction =
  | { do: 'like' | 'unlike'; item: string }
  | { do: 'comment'; item: string; text: string; id: string }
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
    if (text && !s.comments.some(c => c.id === a.id)) s.comments = [{ id: a.id, item: a.item, text, at: now }, ...s.comments].slice(0, 200);
  } else if (a.do === 'uncomment') { const id = a.id; s.comments = s.comments.filter(c => c.id !== id); }
  return s;
}

export interface PostSocial { likes: { agent: string; name: string }[]; comments: { id: string; agent: string; name: string; text: string; at: number }[] }

/** Everyone's reactions, grouped by the feed item they are on. Comments oldest first, like a thread. */
export function socialByItem(parts: Record<string, Social>): Map<string, PostSocial> {
  const out = new Map<string, PostSocial>();
  const at = (item: string) => out.get(item) ?? out.set(item, { likes: [], comments: [] }).get(item)!;
  for (const [agent, s] of Object.entries(parts)) {
    for (const item of s?.likes ?? []) at(item).likes.push({ agent, name: s.name || agent });
    for (const c of s?.comments ?? []) at(c.item).comments.push({ id: c.id, agent, name: s.name || agent, text: c.text, at: c.at });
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
