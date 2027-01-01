// Every number an agent marked bad and hasn't replaced yet, in one place (George, 2027-01-01: some agents look the number up
// themselves instead of moving on to the backup). Pure, tested in test/badNumbers.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import { optedOut } from '../optout/optOut';
import { addNote, knownBad } from '../rules/engine';
import { tagKind } from '../rules/tags';
import { md } from '../rules/time';
import { buildIndex } from './importer';
import { digits10, fmtPhone } from './phones';

const ten = (xs: string[]) => [...new Set(xs.map(digits10).filter(x => x.length === 10))];

/** The numbers marked bad on this contact, oldest first. */
export function badNumbers(c: Contact): string[] {
  if (c.pos?.people) return ten(c.pos.people.flatMap(p => p.numbers.filter(n => n.last?.result === 'wrong').map(n => n.num)));
  const noted = c.notes?.includes('Bad number:') ? [...c.notes.matchAll(/Bad number:\s*([^|]*)/g)].flatMap(m => fmtPhone(m[1]) ?? []) : [];
  return ten([...noted, ...(tagKind(c.tag) === 'bad' ? [c.phone || c.backup] : [])]);
}
/** The ones still waiting for a right number. Nobody on Do Not Call, and nobody handed to another agent. */
export function badToFind(c: Contact): string[] {
  const k = tagKind(c.tag);
  if (k !== 'bad' && !c.pos && !c.notes?.includes('Bad number:')) return [];
  if (k === 'given' || optedOut(c)) return [];
  return badNumbers(c).filter(n => !c.badDone?.includes(n));
}
/** The number Dispatch dials now, or '' when the bad one is all there is. */
export const inUse = (c: Contact) => { const bad = new Set(badNumbers(c)); return [c.phone, c.backup].find(p => digits10(p).length === 10 && !bad.has(digits10(p))) ?? ''; };

export const doneLooking = (c: Contact): Contact => ({ ...c, badDone: [...new Set([...(c.badDone ?? []), ...badNumbers(c)])] });
/** A number the contact never had settles the bad ones, wherever it was typed (Contacts, Needs Number, an import). */
export function withNewNumber(was: Contact | undefined, now: Contact): Contact {
  if (!was || was === now || now.pos) return now;
  const had = new Set(ten([was.phone, was.backup])), bad = badNumbers(was);
  if (!bad.length || !ten([now.phone, now.backup]).some(n => !had.has(n) && !bad.includes(n))) return now;
  return { ...now, badDone: [...new Set([...(now.badDone ?? []), ...bad])] };
}

/** The right number, found: it becomes the main one, and a working number stays as the backup. */
export function addFound(c: Contact, typed: string, all: Contact[], now: number, tz: string): { contact: Contact } | { error: string } {
  const num = fmtPhone(typed), bad = badNumbers(c);
  if (!num) return { error: 'Type a 10-digit number.' };
  const d = digits10(num);
  if (bad.includes(d) || knownBad(c.notes, num)) return { error: `${num} is the number you marked bad.` };
  const keep = inUse(c);
  if (digits10(keep) === d) return { error: `${num} is already the number in use.` };
  const hit = buildIndex(all.filter(o => o.id !== c.id)).phones.get(d);
  if (hit) return { error: `${num} is already on ${hit.where}.` };
  let notes = c.notes;
  for (const b of bad) if (!knownBad(notes, b)) notes = addNote(notes, `Bad number: ${fmtPhone(b)}`);   // so it is never typed back in
  notes = addNote(notes, `${md(now, tz)}: Found a new number: ${num}`);
  return { contact: { ...c, phone: num, backup: keep, tag: tagKind(c.tag) === 'bad' ? '' : c.tag, status: '', newNumberMark: c.dials, notes } };
}

/** When each number was marked bad, by "contact|number". */
export function badDates(log: LogEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of log) if (e.kind === 'Tag' && tagKind(e.tag) === 'bad') out.set(`${e.contactId}|${digits10(e.phone)}`, e.at);
  return out;
}
