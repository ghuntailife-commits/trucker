// Editing a contact's details by hand: checks the numbers the same way Needs Number does, and lists every change
// so the screen can show it before saving. George, 2026-12-04: agents can edit every column of their own contacts
// (list, email, status, dials, next call, date assigned and the notes too).
import type { Contact } from '../rules/types';
import { knownBad } from '../rules/engine';
import { buildIndex } from './importer';
import { digits10, fmtPhone } from './phones';
import { parseState } from './states';
import { TAGS, tagKind, tagShort } from '../rules/tags';
import { md, mdTime, parts, zoned } from '../rules/time';

export interface EditFields {
  first: string; last: string; phone: string; backup: string; job: string; company: string; city: string; state: string; linkedin: string;
  list?: string; email?: string;
  /** Notes one per line, oldest first. */
  notes?: string;
  /** A tag kind ('none', 'callback', …), or 'other' to keep a custom tag as it is. */
  status?: string;
  dials?: string;
  /** Next call / appointment, "YYYY-MM-DDTHH:mm" in the agent's zone; '' = none. */
  next?: string;
  /** Date assigned, "YYYY-MM-DD"; '' = unknown. */
  added?: string;
  /** Spouse on the same household (George, 2026-12-10); a blank first name means no spouse. */
  spFirst?: string; spLast?: string; spPhone?: string; spEmail?: string;
}
export const EDIT_LABELS: Record<keyof EditFields, string> = {
  first: 'First name', last: 'Last name', phone: 'Phone', backup: 'Backup', job: 'Job', company: 'Company', city: 'City', state: 'State', linkedin: 'LinkedIn',
  list: 'List', email: 'Email', notes: 'Notes', status: 'Status', dials: 'Dials', next: 'Next call or appointment', added: 'Date assigned',
  spFirst: 'Spouse first name', spLast: 'Spouse last name', spPhone: 'Spouse phone', spEmail: 'Spouse email',
};
/** The statuses an agent can pick by hand. */
export const STATUS_PICK: [string, string][] = [['none', 'No result (Fresh or Retry)'], ['callback', 'Callback'], ['scheduled', 'Scheduled'], ['noshow', 'No showed'],
  ['notInterested', 'Hung up / not interested'], ['bad', 'Bad number'], ['dnc', 'Do not call'], ['presented', 'Presented'], ['sold', 'Sold'],
  ['calledInto', 'Called into'], ['given', 'Given to another agent']];

const pad = (n: number) => String(n).padStart(2, '0');
export function toDateTimeInput(ms: number | null | undefined, tz: string): string {
  if (ms == null) return '';
  const p = parts(ms, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}
export function toDateInput(ms: number | null | undefined, tz: string): string {
  if (ms == null) return '';
  const p = parts(ms, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
const splitNotes = (s: string) => s.split(' | ').map(x => x.trim()).filter(Boolean);

/** The form's starting values. */
export function editFieldsOf(c: Contact, tz: string): Required<EditFields> {
  return { first: c.first, last: c.last, phone: c.phone, backup: c.backup, job: c.job, company: c.company, city: c.city, state: c.state, linkedin: c.linkedin,
    list: c.list, email: c.email ?? '', notes: splitNotes(c.notes ?? '').join('\n'), status: tagKind(c.tag), dials: String(c.dials ?? 0),
    next: toDateTimeInput(c.callAt, tz), added: toDateInput(c.addedAt, tz),
    spFirst: c.spouse?.first ?? '', spLast: c.spouse?.last ?? '', spPhone: c.spouse?.phone ?? '', spEmail: c.spouse?.email ?? '' };
}

export interface EditPlan { contact: Contact; changes: { field: keyof EditFields; from: string; to: string }[]; error: string }

export function planEdit(c: Contact, f: EditFields, all: Contact[], tz = 'America/New_York', now = Date.now()): EditPlan {
  const x: Contact = { ...c };
  const fail = (error: string): EditPlan => ({ contact: c, changes: [], error });
  const changes: EditPlan['changes'] = [];
  for (const k of ['first', 'last', 'job', 'company', 'city', 'linkedin'] as const) x[k] = f[k].trim();
  if (!x.first && !x.last) return fail('A contact needs a name.');
  if (f.state.trim() !== c.state) {
    const st = parseState(f.state);
    if (!st) return fail(`"${f.state}" is not a US state.`);
    x.state = st.abbr; x.zone = st.zone;
  }
  const idx = buildIndex(all.filter(o => o.id !== c.id));
  for (const k of ['phone', 'backup'] as const) {
    const raw = f[k].trim();
    if (raw === c[k]) continue;
    if (!raw) { x[k] = ''; continue; }
    const p = fmtPhone(raw);
    if (!p) return fail(`${EDIT_LABELS[k]} is not a 10-digit number.`);
    if (knownBad(c.notes, p)) return fail(`${p} was already marked a bad number for this contact.`);
    const hit = idx.phones.get(digits10(p));
    if (hit) return fail(`${p} is already on ${hit.where}.`);
    x[k] = p;
  }
  if (x.phone && x.phone === x.backup) return fail('Phone and backup are the same number.');
  if (!x.phone && x.backup) { x.phone = x.backup; x.backup = ''; }
  if (x.phone !== c.phone && x.phone) { x.newNumberMark = c.dials; if (c.status === 'Cannot Find' || c.status === 'Bad') x.status = ''; }
  for (const k of ['first', 'last', 'phone', 'backup', 'job', 'company', 'city', 'state', 'linkedin'] as const)
    if (x[k] !== c[k]) changes.push({ field: k, from: c[k], to: x[k] });

  // ---- the rest of the columns (only when the form sends them) ----
  if (f.list != null && f.list.trim() !== c.list) {
    if (!f.list.trim()) return fail('A contact needs a list.');
    x.list = f.list.trim(); changes.push({ field: 'list', from: c.list, to: x.list });
  }
  if (f.email != null && f.email.trim() !== (c.email ?? '')) {
    const e = f.email.trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return fail(`"${e}" doesn't look like an email address.`);
    x.email = e; changes.push({ field: 'email', from: c.email ?? '', to: e });
  }
  if (f.dials != null && f.dials.trim() !== String(c.dials ?? 0)) {
    const n = Number(f.dials.trim());
    if (!Number.isInteger(n) || n < 0 || n > 999) return fail('Dials must be a whole number from 0 to 999.');
    x.dials = n; changes.push({ field: 'dials', from: String(c.dials ?? 0), to: String(n) });
  }
  if (f.next != null && f.next !== toDateTimeInput(c.callAt, tz)) {
    let at: number | null = null;
    if (f.next) {
      const m = f.next.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (!m) return fail('Pick a date and time for the next call.');
      at = zoned(+m[1], +m[2], +m[3], +m[4], +m[5], tz);
    }
    x.callAt = at; changes.push({ field: 'next', from: c.callAt != null ? mdTime(c.callAt, tz) : '', to: at != null ? mdTime(at, tz) : '' });
  }
  if (f.added != null && f.added !== toDateInput(c.addedAt, tz)) {
    let at: number | null = null;
    if (f.added) {
      const m = f.added.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return fail('Pick a date assigned.');
      at = zoned(+m[1], +m[2], +m[3], 12, 0, tz);
    }
    x.addedAt = at; changes.push({ field: 'added', from: c.addedAt != null ? md(c.addedAt, tz) : '', to: at != null ? md(at, tz) : '' });
  }
  const notesIn = f.notes != null ? f.notes.split('\n').map(l => l.trim()).filter(Boolean) : null;
  if (notesIn && notesIn.join(' | ') !== splitNotes(c.notes ?? '').join(' | ')) {
    x.notes = notesIn.join(' | ');
    const before = splitNotes(c.notes ?? '').length;
    changes.push({ field: 'notes', from: `${before} note${before === 1 ? '' : 's'}`, to: `${notesIn.length} note${notesIn.length === 1 ? '' : 's'}` });
  }
  if (f.status != null && f.status !== tagKind(c.tag) && f.status !== 'other') {
    const tag = f.status === 'none' ? '' : (TAGS as Record<string, string>)[f.status];
    if (tag == null) return fail('Pick a status.');
    if ((f.status === 'callback' || f.status === 'scheduled') && x.callAt == null) return fail(`A ${f.status === 'callback' ? 'callback' : 'scheduled appointment'} needs a next call time.`);
    x.tag = tag; x.callbackTries = 0; x.noShowTries = 0; x.followUpTries = 0; x.swapMemo = null; x.confirmedAt = null;
    const from = c.tag ? tagShort(c.tag) : 'No result', to = tag ? tagShort(tag) : 'No result';
    x.notes = [x.notes, `${md(now, tz)}: Status changed by hand: ${from} to ${to}`].filter(Boolean).join(' | ');
    changes.push({ field: 'status', from, to });
  }
  // ---- spouse (one household) ----
  if (f.spFirst != null) {
    const s0 = c.spouse ?? null;
    const sf = f.spFirst.trim(), sl = (f.spLast ?? '').trim(), sr = (f.spPhone ?? '').trim(), se = (f.spEmail ?? '').trim();
    let ph = '';
    if (sr && sr === (s0?.phone ?? '')) ph = sr;
    else if (sr) {
      const p2 = fmtPhone(sr);
      if (!p2) return fail("The spouse's phone is not a 10-digit number.");
      const hit = idx.phones.get(digits10(p2));
      if (hit) return fail(`${p2} is already on ${hit.where}.`);
      ph = p2;
    }
    if (ph && (ph === x.phone || ph === x.backup)) return fail("The spouse's phone is the same as this contact's number.");
    if (se && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(se)) return fail(`"${se}" doesn't look like an email address.`);
    if (!sf && (ph || se)) return fail("Enter the spouse's first name.");
    const next = sf ? { first: sf, last: sl, phone: ph, ...(se ? { email: se } : {}) } : null;
    const was = { spFirst: s0?.first ?? '', spLast: s0?.last ?? '', spPhone: s0?.phone ?? '', spEmail: s0?.email ?? '' };
    const now2 = { spFirst: next?.first ?? '', spLast: next?.last ?? '', spPhone: next?.phone ?? '', spEmail: next?.email ?? '' };
    for (const k of ['spFirst', 'spLast', 'spPhone', 'spEmail'] as const) if (was[k] !== now2[k]) changes.push({ field: k, from: was[k], to: now2[k] });
    if (changes.some(ch => ch.field.startsWith('sp'))) x.spouse = next;
  }
  return { contact: x, changes, error: '' };
}
