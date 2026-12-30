// Notes the agent types on an appointment or callback (George, 2026-12-29: "add notes to an appointment or edit notes").
// They live in the contact's own notes as a dated line, "12/29: Appointment note: <text>", so they show in History, on
// Today, in the call brief and on the Google Calendar event without a second copy to keep in step. Pure, tested in
// test/apptNotes.test.ts. A typed note is always saved word for word: "call him @ 5pm" never becomes a callback.
import type { Contact } from '../rules/types';
import { addNote } from '../rules/engine';

export const MAX_NOTE = 1000;
const OWN = /^(\d{1,2}\/\d{1,2}): Appointment note: ([\s\S]*)$/;
const DATED = /^(\d{1,2}\/\d{1,2}): ([\s\S]*)$/;
/** Lines Dispatch writes itself. Other rules read some of them (no-show dates, appointment times, texts sent), so the
 *  calendar doesn't offer to edit them. */
const BY_DISPATCH = new RegExp('^(' + [
  'Scheduled ', 'Appointment (moved|length|for) ', 'Callback ', 'No-show', 'Confirmed appt', 'Sold - ', 'Presented, no sale', 'Spouse', 'Called into',
  'Call notes \\(AI\\)', 'Call recording', '(Quo|Dispatch) (call|voicemail|text)', 'Text(ed)? ', 'Follow-up try', 'Booked online', 'Status changed by hand',
  'Bad number', 'Both numbers', 'Backup ', 'New main number', 'Main number', 'Moved from ', 'Returned to the library', 'Back to the ', 'Paused by you', 'Rested by you',
  '(Rest|Pause) ended', 'Referred by ', 'POS policy', 'Presentation', 'Voicemail', 'Email', 'Reminder',
].join('|') + ')', 'i');

const linesOf = (notes: string) => String(notes || '').split(' | ').map(x => x.trim()).filter(Boolean);
/** One line, and never the " | " that separates notes. */
export const cleanNote = (text: string) => String(text || '').replace(/\s+/g, ' ').replace(/\s*\|\s*/g, ' / ').trim().slice(0, MAX_NOTE);

export interface ApptNote { line: string; day: string; text: string }
/** The notes typed on this contact's appointments, newest first. */
export function apptNotes(notes: string): ApptNote[] {
  return linesOf(notes).flatMap(line => { const m = line.match(OWN); return m ? [{ line, day: m[1], text: m[2] }] : []; }).reverse();
}
export const isApptNote = (line: string) => OWN.test(line);

/** What can be edited in a note line, or null when Dispatch wrote the line itself. */
export function editableText(line: string): string | null {
  const own = line.match(OWN); if (own) return own[2];
  const m = line.match(DATED);
  const body = m ? m[2] : line;
  return BY_DISPATCH.test(body) ? null : body;
}

type Change = { contact: Contact; events: never[]; message: string; refused?: string; ignored?: boolean };
const name = (c: Contact) => `${c.first} ${c.last}`.trim();

export function addApptNote(c: Contact, text: string, now: number, tz: string): Change {
  const val = cleanNote(text);
  if (!val) return { contact: c, events: [], message: '', ignored: true };
  const day = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).format(now);
  return { contact: { ...c, notes: addNote(c.notes, `${day}: Appointment note: ${val}`) }, events: [], message: `${name(c)}: note added.` };
}

/** Changes one note line (its date stays), or takes it out when `text` is null. `line` is the line the screen showed: if it
 *  was changed or removed somewhere else since, nothing changes. */
export function changeNote(c: Contact, line: string, text: string | null): Change {
  const no = (refused: string): Change => ({ contact: c, events: [], message: '', refused });
  const old = editableText(line);
  if (old == null) return no('Dispatch wrote that line, so it can’t be edited here.');
  const all = linesOf(c.notes), i = all.lastIndexOf(line.trim());
  if (i < 0) return no(`That note on ${name(c)} was changed somewhere else. Nothing was saved. Check it and try again.`);
  if (text == null) { all.splice(i, 1); return { contact: { ...c, notes: all.join(' | ') }, events: [], message: `${name(c)}: note deleted.` }; }
  const val = cleanNote(text);
  if (!val) return no('The note is empty. Use Delete to take it off.');
  if (val === old) return { contact: c, events: [], message: '', ignored: true };
  all[i] = line.trim().slice(0, line.trim().length - old.length) + val;
  return { contact: { ...c, notes: all.join(' | ') }, events: [], message: `${name(c)}: note saved.` };
}
