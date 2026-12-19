// Support & ideas (George, 2026-12-19): anyone on the team sends a problem or an idea; it comes to George, who
// opens the ticket, answers, and marks it New / Being worked on / Resolved / Not doing. The person who sent it
// sees the status and every answer. Stored one ticket per row: kv key dispatch-support, part = ticket id.

export const SUPPORT_KEY = 'dispatch-support';
export type TicketKind = 'problem' | 'idea';
export type TicketStatus = 'new' | 'working' | 'resolved' | 'notdoing';
export const STATUS_LABEL: Record<TicketStatus, string> = { new: 'New', working: 'Being worked on', resolved: 'Resolved', notdoing: 'Not doing' };
export const KIND_LABEL: Record<TicketKind, string> = { problem: 'Problem', idea: 'Idea' };

export interface TicketNote { by: string; name: string; text: string; at: number; status?: TicketStatus; pics?: string[] }
export interface Ticket {
  id: string;
  kind: TicketKind;
  by: string;
  byName: string;
  title: string;
  text: string;
  /** Pictures (screenshots) as small JPEG data URLs, at most 3. */
  pics?: string[];
  /** Where they were in Dispatch when they sent it, and which build. */
  where?: string;
  version?: string;
  at: number;
  status: TicketStatus;
  statusAt: number;
  /** Answers and status changes, oldest first. */
  notes: TicketNote[];
  /** Last time anyone changed it (new answer or status). */
  updatedAt: number;
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const cleanPics = (p: unknown) => (Array.isArray(p) ? p : []).filter((x): x is string => typeof x === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(x) && x.length < 800_000).slice(0, 3);

export function newTicket(input: { kind?: unknown; title?: unknown; text?: unknown; pics?: unknown; where?: unknown; version?: unknown }, who: { id: string; name: string }, now: number, id: string): Ticket | { error: string } {
  const kind: TicketKind = input.kind === 'idea' ? 'idea' : 'problem';
  const text = clean(input.text, 6000);
  const title = clean(input.title, 140) || text.split('\n')[0].slice(0, 80);
  if (!title && !text) return { error: 'Write what happened or what your idea is.' };
  const pics = cleanPics(input.pics);
  return { id, kind, by: who.id, byName: who.name, title, text, ...(pics.length ? { pics } : {}), where: clean(input.where, 80) || undefined, version: clean(input.version, 40) || undefined,
    at: now, status: 'new', statusAt: now, notes: [], updatedAt: now };
}

/** An answer, a status change, or both. Only the admin changes the status. */
export function addNote(t: Ticket, who: { id: string; name: string; admin: boolean }, input: { text?: unknown; status?: unknown; pics?: unknown }, now: number): Ticket | { error: string } {
  const text = clean(input.text, 6000);
  const pics = cleanPics(input.pics);
  const status = typeof input.status === 'string' && input.status in STATUS_LABEL ? input.status as TicketStatus : undefined;
  if (status && !who.admin) return { error: 'Only George changes the status.' };
  if (!who.admin && who.id !== t.by) return { error: 'That ticket is not yours.' };
  const changed = status && status !== t.status ? status : undefined;
  if (!text && !changed && !pics.length) return { error: 'Nothing to add.' };
  const note: TicketNote = { by: who.id, name: who.name, text, at: now, ...(changed ? { status: changed } : {}), ...(pics.length ? { pics } : {}) };
  // the sender writing again on a resolved ticket opens it again
  const reopen = !who.admin && (t.status === 'resolved' || t.status === 'notdoing') && !!text;
  const next: TicketStatus = changed ?? (reopen ? 'new' : t.status);
  return { ...t, notes: [...t.notes, note], status: next, statusAt: next !== t.status ? now : t.statusAt, updatedAt: now };
}

/** What a person may see: the admin every ticket, everyone else their own. */
export function visibleTickets(all: Ticket[], who: { id: string; admin: boolean }): Ticket[] {
  return all.filter(t => who.admin || t.by === who.id);
}

/** Open ones first (New, then Being worked on), newest change first inside each group. */
export function sortTickets(list: Ticket[]): Ticket[] {
  const rank: Record<TicketStatus, number> = { new: 0, working: 1, resolved: 2, notdoing: 3 };
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt - a.updatedAt);
}

/** The badge on the Help button: for the admin, tickets still New or written to by the sender since he last looked;
 *  for anyone else, their tickets George answered or changed since they last looked. */
export function unreadCount(list: Ticket[], who: { id: string; admin: boolean }, seenAt: Record<string, number>): number {
  return list.filter(t => {
    const seen = seenAt[t.id] ?? 0;
    if (who.admin) return t.status === 'new' && t.by !== who.id ? true : t.notes.some(n => n.by !== who.id && n.at > seen);
    if (t.by !== who.id) return false;
    return t.notes.some(n => n.by !== who.id && n.at > seen);
  }).length;
}
