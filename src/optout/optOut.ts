// Do Not Call for voice calls: who asked not to be called, and which numbers that covers. Pure, tested in
// test/optOut.test.ts. Three things stay apart from this (George, 2026-12-22): Impact's DO NOT CALL (a wrong number to
// replace, src/pos/policy.ts), a number the phone company won't connect, and a STOP text (texts only).
//
// The Do Not Call result sits on the contact and never says which of its numbers was meant, so it covers every number
// the contact has. It outlives a changed status, a replaced number and a move to another agent (Contact.optOut).
import type { Contact, LogEvent } from '../rules/types';
import { digits10 } from '../contacts/phones';
import { tagKind } from '../rules/tags';

/** This contact asked not to be called, now or before someone changed the status by hand. */
export const optedOut = (c: Pick<Contact, 'tag' | 'optOut'>) => tagKind(c.tag) === 'dnc' || !!c.optOut;

const ten = (list: (string | null | undefined)[]) => [...new Set(list.map(x => digits10(x ?? '')).filter(x => x.length === 10))];
/** Every number on the contact, a POS household's people included. */
export const numbersOn = (c: Contact) => ten([c.phone, c.backup, ...(c.pos?.people ?? []).flatMap(p => p.numbers.map(n => n.num)),
  ...(c.pos?.people ? [] : (c.pos?.policies ?? []).flatMap(p => [p.home, p.mobile]))]);
/** The numbers this contact's opt-out covers: what it has now and what it had. */
const covered = (c: Contact) => ten([...numbersOn(c), ...(c.optOut?.nums ?? []),
  ...(c.pos?.people ?? []).flatMap(p => p.numbers.flatMap(n => (n.past ?? []).map(x => x.num)))]);

/** Numbers that can't be called because of these contacts. `marks`: also numbers an import found on Do Not Call somewhere
 *  else (PosRecord.stop); left out when working out where an opt-out comes from. */
export function optOutNumbers(contacts: Contact[], marks = true): Set<string> {
  const out = new Set<string>();
  for (const c of contacts) {
    if (optedOut(c)) for (const n of covered(c)) out.add(n);
    if (marks) for (const n of c.pos?.stop ?? []) out.add(n);
  }
  return out;
}

/** Why every number is blocked, in the agent's words. */
export const optOutNote = (c: Contact) => numbersOn(c).length < 2 ? `This ${c.pos ? 'household' : 'contact'} asked not to be called.`
  : `This ${c.pos ? 'household' : 'contact'} is on Do Not Call. The Do Not Call result doesn’t say which number was meant, so every number here is blocked. Changing a number doesn’t lift it.`;

/** Carries an opt-out through any change to a contact: a new status, a replaced number, an edit. Undo still takes back a
 *  slip, because it restores the contact as it was. */
export function keepOptOut(before: Contact | undefined, after: Contact, at: number): Contact {
  if (!before || !optedOut(before)) return after;
  const had = covered(before), has = new Set(covered(after));
  if (tagKind(after.tag) === 'dnc' && had.every(n => has.has(n)) && (after.optOut || !before.optOut)) return after;
  return { ...after, optOut: { at: before.optOut?.at ?? at, nums: [...new Set([...(before.optOut?.nums ?? []), ...had])] } };
}

/** Opted-out contacts and their numbers, by contact id. */
export const optedBy = (contacts: Contact[]) => new Map(contacts.filter(optedOut).map(c => [c.id, [...optOutNumbers([c], false)]]));
/** Numbers an Undo freed: the contact is still here and no longer opted out. One that was deleted, handed over or sent
 *  back to the library frees nothing. */
export function undone(before: Map<string, string[]>, contacts: Contact[]): string[] {
  const here = new Map(contacts.map(c => [c.id, c])), still = optOutNumbers(contacts);
  return [...before].flatMap(([id, nums]) => { const c = here.get(id); return c && !optedOut(c) ? nums.filter(n => !still.has(n)) : []; });
}

export interface Row { key: string; part: string; value: unknown }
type Lib = { phone?: string; backup?: string; dncCheck?: boolean; history?: { tag?: string; returnedAt?: number } };
/** The saved lists an opt-out can come from: agents' lists, contacts on their way to an agent or back, and the library. */
export const isSource = (key: string) => /^dispatch-(agent|inbox|libreturn)-/.test(key) || key === 'dispatch-library-v1';
/** Numbers of library contacts George reviewed and cleared. */
export const clearedIn = (rows: Row[]) => new Set(rows.filter(r => r.key === 'dispatch-library-v1' && r.part.startsWith('c:') && Array.isArray(r.value))
  .flatMap(r => (r.value as Lib[]).filter(c => c.dncCheck === false && tagKind(c.history?.tag) === 'dnc').flatMap(c => ten([c.phone, c.backup]))));
/** Every number on Do Not Call across the team, from the saved lists themselves: each agent's contacts, their Do Not Call
 *  results on contacts that have left their list, contacts being moved, and the library's DNC check. A contact George cleared in the library is
 *  off again, unless something else still holds the number. */
export function optOutsFrom(rows: Row[]): Map<string, { by: string }> {
  const out = new Map<string, { by: string }>();
  const put = (n: string, by: string) => { if (!out.has(n)) out.set(n, { by }); };
  const agents = new Map<string, { contacts: Contact[]; log: LogEvent[] }>(), cleared = new Map<string, number>();
  for (const r of rows) {
    const box = /^dispatch-(?:inbox|libreturn)-(.+)$/.exec(r.key)?.[1];
    if (box) {
      const v = r.value as { contacts?: Contact[]; items?: { contact: Contact }[] } | null;
      for (const n of optOutNumbers([...(v?.contacts ?? []), ...(v?.items ?? []).map(x => x.contact)].filter(Boolean), false)) put(n, box);
      continue;
    }
    if (!Array.isArray(r.value)) continue;
    const id = /^dispatch-agent-(.+)$/.exec(r.key)?.[1];
    if (id) {
      const a = agents.get(id) ?? { contacts: [], log: [] }; agents.set(id, a);
      if (r.part.startsWith('c:')) for (const c of r.value as Contact[]) a.contacts.push(c);
      else if (r.part.startsWith('l:')) for (const e of r.value as LogEvent[]) if (e.kind === 'Tag') a.log.push(e);
    } else if (r.key === 'dispatch-library-v1' && r.part.startsWith('c:')) for (const c of r.value as Lib[]) {
      const held = c.dncCheck || (c.dncCheck == null && tagKind(c.history?.tag) === 'dnc');
      for (const n of ten([c.phone, c.backup])) if (held) put(n, 'library'); else cleared.set(n, Math.max(cleared.get(n) ?? 0, c.history?.returnedAt ?? 0));
    }
  }
  for (const [id, a] of agents) {
    for (const n of optOutNumbers(a.contacts, false)) put(n, id);
    const here = new Set(a.contacts.map(c => c.id)), last = new Map<string, LogEvent>();
    for (const e of a.log) if (!here.has(e.contactId) && (last.get(e.contactId)?.at ?? 0) <= e.at) last.set(e.contactId, e);
    for (const e of last.values()) if (tagKind(e.tag) === 'dnc') for (const n of ten([e.phone])) if ((cleared.get(n) ?? 0) < e.at) put(n, id);
  }
  return out;
}
