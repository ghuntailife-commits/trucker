// The contact library (George, 2026-11-26): every contact George buys or pulls lives here until he hands it to an
// agent. Was the Lead Library sheet: one tab per state, columns First…Notes, then "Given to" and "Date given".
// Agents can only be sent contacts in states they are licensed in (they set those in their profile menu).
import type { Contact } from '../rules/types';
import { totalDials } from './carry';
import { dropHeader, IMPORT_COLUMNS, planImport } from '../contacts/importer';
import { parseState } from '../contacts/states';
import { zoned } from '../rules/time';
import { digits10, norm } from '../contacts/phones';
import { isAged, isResting, needsDncCheck } from './resting';
import { tagKind } from '../rules/tags';
import { optedOut } from '../optout/optOut';

export interface LibraryContact {
  id: string;
  first: string; last: string; phone: string; job: string; company: string; city: string;
  /** Two-letter state. */
  state: string;
  linkedin: string; backup: string; notes: string;
  /** Who has it, as written on the sheet ("George", "Marshall"); empty while it is still in the library. */
  givenTo: string;
  givenAt: number | null;
  /** When it came into the library (George, 2026-11-30: "Date uploaded"); missing on contacts from before then. */
  addedAt?: number;
  /** Set when an agent sent it back from their list: where they got to with it. */
  history?: { dials: number; tag: string; lastDialed: number | null; returnedBy: string; returnedAt: number; reason: string };
  /** Resting in the library until this time (src/library/resting.ts); can't be handed out before then. */
  restUntil?: number | null;
  /** A union hardcard contact (George, 2026-12-20): goes to the agent's Hardcards list, and its photos travel with it
   *  (kv dispatch-hcphoto-library, part = library id). */
  hardcard?: boolean;
  /** Came back marked Do not call: held for George's DNC check, never handed out until he clears it (2026-12-21). */
  dncCheck?: boolean;
}

/** One send, so it can be undone. */
export interface Handout { id: string; at: number; agent: string; agentName: string; items: { libId: string; contactId: string }[]; undoneAt?: number }

export interface LibraryState { v: 1; contacts: LibraryContact[]; handouts: Handout[] }

export interface Recipient { id: string; name: string; states: string[] }

const clean = (v: unknown) => String(v ?? '').trim();

/** A Lead Library tab (A: First … J: Notes, K: Given to, L: Date given) to library contacts. Read only: the sheet is never written. */
export function fromSheet(tab: string, rows: string[][], nextId: (i: number) => string, tz = 'America/New_York'): LibraryContact[] {
  const tabState = parseState(tab);
  return dropHeader(rows).flatMap((r, i) => {
    const g = (k: number) => clean(r[k]);
    if (!g(0) && !g(1)) return [];
    const st = parseState(g(6)) ?? tabState;
    return [{ id: nextId(i), first: g(0), last: g(1), phone: g(2), job: g(3), company: g(4), city: g(5), state: st?.abbr ?? g(6),
      linkedin: g(7), backup: g(8), notes: g(9), givenTo: g(10), givenAt: parseDay(g(11), tz) }];
  });
}

/** "11/24/2026", "11/24" or "2026-11-24" to noon that day; anything else is null. */
export function parseDay(s: string, tz = 'America/New_York'): number | null {
  let y: number, m: number, d: number;
  const a = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/), b = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (a) { m = +a[1]; d = +a[2]; y = a[3] ? (a[3].length === 2 ? 2000 + +a[3] : +a[3]) : new Date().getFullYear(); }
  else if (b) { y = +b[1]; m = +b[2]; d = +b[3]; }
  else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return zoned(y, m, d, 12, 0, tz);   // noon, so the day reads the same in every US zone
}

/** Is the agent licensed in this state? Their list holds full names ("Texas"); the library holds "TX". */
export function licensed(states: string[], abbr: string): boolean {
  return states.some(s => parseState(s)?.abbr === abbr);
}

export interface StateCount { state: string; name: string; total: number; open: number }
export function stateCounts(lib: LibraryContact[], now = Date.now()): StateCount[] {
  const m = new Map<string, StateCount>();
  for (const c of lib) {
    const k = c.state || '?';
    const e = m.get(k) ?? { state: k, name: parseState(k)?.name ?? 'Unknown state', total: 0, open: 0 };
    e.total++; if (!c.givenTo && !isAged(c, now)) e.open++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
}

/** The states an agent is licensed in, as the library writes them ("TX"). */
export const licensedSet = (states: string[]): Set<string> => new Set(states.flatMap(s => parseState(s)?.abbr ?? []));
/** The state list for the agent being given contacts (George, 2026-12-30): their licensed states first, also ones the
 *  library has nobody in, and every other state apart. */
export function statesFor(counts: StateCount[], states: string[]): { theirs: StateCount[]; others: StateCount[] } {
  const lic = licensedSet(states), have = new Set(counts.map(c => c.state));
  const none = [...lic].filter(s => !have.has(s)).map(s => ({ state: s, name: parseState(s)?.name ?? s, total: 0, open: 0 }));
  return { theirs: [...counts.filter(c => lic.has(c.state)), ...none.sort((a, b) => a.name.localeCompare(b.name))], others: counts.filter(c => !lic.has(c.state)) };
}

/** How many each person has been given, by the name written in Given to. */
export function givenCounts(lib: LibraryContact[]): { name: string; n: number }[] {
  const m = new Map<string, { name: string; n: number }>();
  for (const c of lib) if (c.givenTo) {
    const k = c.givenTo.toLowerCase(), e = m.get(k) ?? { name: c.givenTo, n: 0 };
    e.n++; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

export interface HandoutLine { libId: string; name: string; state: string; ok: boolean; result: string; contact?: Contact;
  /** The same person sitting untouched in another agent's contacts: taken off their list when this is sent. */
  moveFrom?: { agent: string; agentName: string; contactId: string }[] }

/**
 * No contact is worked by two agents (George, 2026-11-26). Checks each send against every other agent's contacts by
 * phone (main or backup) and by name + company. If another agent has the person but has not called them yet, the send
 * goes ahead and takes them off that agent's list; if the other agent has already called or tagged them, it is skipped.
 */
export function checkOtherAgents(plan: HandoutLine[], others: { id: string; name: string; contacts: Contact[] }[]): HandoutLine[] {
  const idx = others.map(o => {
    const phones = new Map<string, Contact>(), names = new Map<string, Contact>();
    for (const c of o.contacts) {
      for (const p of [c.phone, c.backup]) { const d = digits10(p); if (d.length === 10) phones.set(d, c); }
      names.set(`${norm(c.first)}|${norm(c.last)}|${norm(c.company)}`, c);
    }
    return { o, phones, names };
  });
  return plan.map(l => {
    if (!l.ok || !l.contact) return l;
    const c = l.contact, moveFrom: NonNullable<HandoutLine['moveFrom']> = [];
    for (const { o, phones, names } of idx) {
      let hit: Contact | undefined;
      for (const p of [c.phone, c.backup]) { const d = digits10(p); if (d.length === 10) { hit = phones.get(d); if (hit) break; } }
      hit ??= names.get(`${norm(c.first)}|${norm(c.last)}|${norm(c.company)}`);
      if (!hit) continue;
      if (hit.dials > 0 || hit.tag || hit.lastDialed) return { ...l, ok: false, contact: undefined,
        result: `Skipped - ${o.name} is already working this contact${hit.dials ? ` (${hit.dials} dial${hit.dials === 1 ? '' : 's'})` : ''}` };
      moveFrom.push({ agent: o.id, agentName: o.name, contactId: hit.id });
    }
    return moveFrom.length ? { ...l, moveFrom, result: `${l.result}, and take it off ${moveFrom.map(m => m.agentName).join(' and ')}'s list (not called yet)` } : l;
  });
}

/** What sending these library contacts to this agent would do, before anything is saved. Same duplicate check as Import. */
export function planHandout(ids: string[], lib: LibraryContact[], to: Recipient, theirs: Contact[], opts: { now: number; nextId: (i: number) => string; resting?: boolean }): HandoutLine[] {
  const byId = new Map(lib.map(c => [c.id, c]));
  const picked = ids.map(id => byId.get(id)).filter((c): c is LibraryContact => !!c);
  const out: HandoutLine[] = [], send: LibraryContact[] = [];
  for (const c of picked) {
    const name = `${c.first} ${c.last}`.trim();
    if (c.givenTo) out.push({ libId: c.id, name, state: c.state, ok: false, result: `Skipped - already given to ${c.givenTo}` });
    else if (needsDncCheck(c)) out.push({ libId: c.id, name, state: c.state, ok: false, result: 'Skipped - waiting for a DNC check' });
    else if (!opts.resting && isResting(c, opts.now)) out.push({ libId: c.id, name, state: c.state, ok: false, result: `Skipped - resting until ${new Date(c.restUntil!).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/New_York' })}` });
    else if (!licensed(to.states, c.state)) out.push({ libId: c.id, name, state: c.state, ok: false, result: `Skipped - ${to.name} is not licensed in ${parseState(c.state)?.name ?? c.state}` });
    else { out.push({ libId: c.id, name, state: c.state, ok: true, result: '' }); send.push(c); }
  }
  const rows = [[...IMPORT_COLUMNS] as string[], ...send.map(c => [c.first, c.last, c.phone, c.job, c.company, c.city, c.state, c.linkedin, c.backup, c.notes])];
  const lines = planImport(rows, theirs, opts);
  send.forEach((c, i) => {
    const line = out.find(l => l.libId === c.id)!, p = lines[i];
    line.ok = p.ok; line.contact = p.contact && c.history?.dials ? { ...p.contact, priorDials: c.history.dials } : p.contact;   // earlier agents' dials, out of sight
    if (line.contact && c.hardcard) line.contact = { ...line.contact, list: 'Hardcards' };
    line.result = p.ok ? p.result.replace('Will import to', 'Will add to') : p.result;
  });
  return out;
}

/** The plan without contacts given out since it was made. A preview opened twice sent 326 contacts to one agent twice, 1.7
 *  seconds apart (George, 2026-12-29): the second plan was made before the first send was recorded. */
export function stillFree(plan: HandoutLine[], lib: LibraryContact[]): HandoutLine[] {
  const to = new Map(lib.filter(c => c.givenTo).map(c => [c.id, c.givenTo]));
  const here = new Set(lib.map(c => c.id)), seen = new Set<string>();
  return plan.map(l => {
    if (!l.ok) return l;
    const why = to.has(l.libId) ? `Skipped - already given to ${to.get(l.libId)}` : !here.has(l.libId) ? 'Skipped - no longer in the library' : seen.has(l.libId) ? 'Skipped - already in this send' : '';
    seen.add(l.libId);
    return why ? { ...l, ok: false, result: why, contact: undefined, moveFrom: undefined } : l;
  });
}

/** Marks the sent contacts as given and records the send for Undo. */
export function applyHandout(state: LibraryState, plan: HandoutLine[], to: Recipient, now: number, id: string): { state: LibraryState; handout: Handout; added: Contact[] } {
  const ok = plan.filter(l => l.ok && l.contact);
  const given = new Set(ok.map(l => l.libId));
  const handout: Handout = { id, at: now, agent: to.id, agentName: to.name, items: ok.map(l => ({ libId: l.libId, contactId: l.contact!.id })) };
  return {
    state: { ...state, contacts: state.contacts.map(c => (given.has(c.id) ? { ...c, givenTo: to.name, givenAt: now } : c)), handouts: [...state.handouts, handout] },
    handout, added: ok.map(l => l.contact!),
  };
}

/** Takes a send back: contacts the agent has not dialed or tagged go back to the library; the rest stay with the agent. */
export function undoHandout(state: LibraryState, handoutId: string, theirs: Contact[], now: number): { state: LibraryState; remove: string[]; kept: string[] } {
  const h = state.handouts.find(x => x.id === handoutId);
  if (!h || h.undoneAt) return { state, remove: [], kept: [] };
  const byId = new Map(theirs.map(c => [c.id, c]));
  const remove: string[] = [], back = new Set<string>(), kept: string[] = [];
  for (const it of h.items) {
    const c = byId.get(it.contactId);
    if (!c || (c.dials === 0 && !c.tag && !c.lastDialed)) { if (c) remove.push(c.id); back.add(it.libId); }
    else kept.push(`${c.first} ${c.last}`);
  }
  return {
    state: { ...state, contacts: state.contacts.map(c => (back.has(c.id) ? { ...c, givenTo: '', givenAt: null } : c)),
      handouts: state.handouts.map(x => (x.id === handoutId ? { ...x, undoneAt: now } : x)) },
    remove, kept,
  };
}

// ---------- adding to the library (CSV import, Lead Library sheet move) ----------

const H: Record<string, keyof LibraryContact | 'name'> = {
  first: 'first', firstname: 'first', last: 'last', lastname: 'last', name: 'name', fullname: 'name', phone: 'phone', phonenumber: 'phone', mobile: 'phone', cell: 'phone',
  job: 'job', jobtitle: 'job', title: 'job', role: 'job', position: 'job', company: 'company', employer: 'company', union: 'company', city: 'city', state: 'state',
  linkedin: 'linkedin', linkedinurl: 'linkedin', backup: 'backup', backupphone: 'backup', phone2: 'backup', notes: 'notes', note: 'notes',
  givento: 'givenTo', dategiven: 'givenAt',
};
const nk = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** A pasted or uploaded table to library contacts. Uses the header row when it has one (any column order), else the sheet's order. */
export function libraryFromTable(rows: string[][], nextId: (i: number) => string, tz = 'America/New_York'): LibraryContact[] {
  const head = (rows[0] ?? []).map(c => H[nk(c)]);
  if (head.filter(Boolean).length < 2) return fromSheet('', rows, nextId, tz);
  return rows.slice(1).flatMap((r, i) => {
    const o: Record<string, string> = {};
    head.forEach((k, j) => { if (k && !o[k]) o[k] = String(r[j] ?? '').trim(); });
    if (o.name && !o.first && !o.last) { const w = o.name.split(/\s+/); o.first = w[0] ?? ''; o.last = w.slice(1).join(' '); }
    if (!o.first && !o.last) return [];
    const st = parseState(o.state ?? '');
    return [{ id: nextId(i), first: o.first ?? '', last: o.last ?? '', phone: o.phone ?? '', job: o.job ?? '', company: o.company ?? '', city: o.city ?? '',
      state: st?.abbr ?? (o.state ?? ''), linkedin: o.linkedin ?? '', backup: o.backup ?? '', notes: o.notes ?? '', givenTo: o.givenTo ?? '', givenAt: parseDay(o.givenAt ?? '', tz) }];
  });
}

export interface LibraryAddPlan { add: LibraryContact[]; skipped: { name: string; why: string }[] }

/**
 * What adding these contacts would do, without doing it. Skips ones already given to an agent (George 2026-11-26:
 * "if it shows on the sheet that it has been given to an agent already don't add it"), ones with no usable state,
 * and ones already in the library or already in an agent's lists (same phone, or same name and company).
 * Each one left out says where its match is: in the library, with which agent, or twice in the file (George, 2026-11-30:
 * "it said they were already in with an agent, where are they").
 */
export function planLibraryAdd(incoming: LibraryContact[], lib: LibraryContact[], agentsContacts: { phone: string; backup: string; first: string; last: string; company: string; agent?: string }[] = [], now = Date.now()): LibraryAddPlan {
  const d10 = (p: string) => p.replace(/\D/g, '').slice(-10);
  // the first place each phone and each name was seen
  const phones = new Map<string, string>(), names = new Map<string, string>();
  const nameKey = (c: { first: string; last: string; company: string }) => (nk(c.first) || nk(c.last) ? `${nk(c.first)}|${nk(c.last)}|${nk(c.company)}` : '');   // no name: never a name match
  const remember = (c: { phone: string; backup: string; first: string; last: string; company: string }, where: string) => {
    for (const p of [c.phone, c.backup]) { const d = d10(p); if (d.length === 10 && !phones.has(d)) phones.set(d, where); }
    const k = nameKey(c); if (k && !names.has(k)) names.set(k, where);
  };
  agentsContacts.forEach(c => remember(c, c.agent ? `Already with ${c.agent}` : 'Already with an agent'));
  lib.forEach(c => remember(c, c.givenTo ? `Already in the library, given to ${c.givenTo}` : 'Already in the library, not given out yet'));
  const add: LibraryContact[] = [], skipped: { name: string; why: string }[] = [];
  for (const c of incoming) {
    const name = `${c.first} ${c.last}`.trim();
    if (nk(c.first) === 'first' && nk(c.last) === 'last') continue;                       // a header row
    if (!c.last && !c.company && !c.phone && !c.city) continue;                            // a title or note row, not a person
    if (c.givenTo) { skipped.push({ name, why: `Already given to ${c.givenTo}` }); continue; }
    if (!parseState(c.state)) { skipped.push({ name, why: `No state${c.state ? ` ("${c.state}")` : ''}` }); continue; }
    const ph = [c.phone, c.backup].map(d10).filter(d => d.length === 10);
    const where = ph.map(d => phones.get(d)).find(Boolean) ?? names.get(nameKey(c));
    if (where) { skipped.push({ name, why: where }); continue; }
    add.push({ ...c, state: parseState(c.state)!.abbr, givenTo: '', givenAt: null, addedAt: now });
    remember(c, 'Twice in this file');
  }
  return { add, skipped };
}

/** Contacts an agent sent back from their own list (useDialer.removeToLibrary). The library takes them back as not
 *  given out, with the agent's notes (all the call history lines) and a summary of where they got to. A contact the
 *  library already has (it was handed out from here, or same phone or name and company) is updated, not doubled. */
/** Which library contact each returned contact became (for moving hardcard photos along). */
export interface ReturnLink { by: string; contactId: string; libId: string; hardcard: boolean }
export function mergeReturns(state: LibraryState, items: { contact: Contact; by?: string; byName: string; at: number; reason: string; restUntil?: number }[], nextId: (i: number) => string): { state: LibraryState; added: number; updated: number; links: ReturnLink[] } {
  const contacts = state.contacts.map(c => ({ ...c }));
  const handed = new Map<string, string>();
  for (const h of state.handouts) for (const it of h.items) handed.set(it.contactId, it.libId);
  let added = 0, updated = 0;
  const links: ReturnLink[] = [];
  items.forEach((r, i) => {
    const c = r.contact, ph = digits10(c.phone || c.backup), nm = norm(`${c.first}|${c.last}|${c.company}`);
    const hit = contacts.find(l => l.id === handed.get(c.id))
      ?? contacts.find(l => ph.length === 10 && (digits10(l.phone) === ph || digits10(l.backup) === ph))
      ?? contacts.find(l => norm(`${l.first}|${l.last}|${l.company}`) === nm);
    const history = { dials: totalDials(c), tag: c.tag, lastDialed: c.lastDialed, returnedBy: r.byName, returnedAt: r.at, reason: r.reason };
    const rest = { restUntil: r.restUntil ?? null, dncCheck: optedOut(c) };
    const hc = c.list === 'Hardcards';
    if (hit) { Object.assign(hit, { givenTo: '', givenAt: null, notes: c.notes || hit.notes, phone: c.phone || hit.phone, backup: c.backup || hit.backup, history, ...rest, ...(hc ? { hardcard: true } : {}) }); updated++; links.push({ by: r.by ?? '', contactId: c.id, libId: hit.id, hardcard: hc || !!hit.hardcard }); }
    else {
      const id = nextId(i);
      contacts.push({ id, first: c.first, last: c.last, phone: c.phone, job: c.job, company: c.company, city: c.city, state: c.state,
        linkedin: c.linkedin, backup: c.backup, notes: c.notes, givenTo: '', givenAt: null, addedAt: r.at, history, ...rest, ...(hc ? { hardcard: true } : {}) });
      added++; links.push({ by: r.by ?? '', contactId: c.id, libId: id, hardcard: hc });
    }
  });
  return { state: { ...state, contacts }, added, updated, links };
}

/** When a library contact was uploaded. Contacts uploaded before Dispatch kept the date (11/30) still carry the time in
 *  their id ("c-<time in base 36>-..."), so the Date uploaded column and its sort work for them too (George, 2026-11-30). */
export function uploadedAt(c: { id: string; addedAt?: number }, now = Date.now()): number | null {
  if (c.addedAt) return c.addedAt;
  const m = /^(?:c-|lib-r)([0-9a-z]{8,9})-/.exec(c.id);   // lib-r = sent back by an agent
  const t = m ? parseInt(m[1], 36) : NaN;
  return t > Date.UTC(2026, 10, 1) && t <= now + 60_000 ? t : null;
}

/** Library contacts marked "not given out" that an agent is already working: they reached the agent another way
 *  (brought over from a sheet, or imported by the agent), so the library copy was never marked (George, 2026-12-19:
 *  358 such contacts). Matched by phone, LinkedIn, or name + state with the same company (or city when no company).
 *  Returns library id -> the agent's name. */
export function alreadyWorked(lib: LibraryContact[], agents: { name: string; contacts: Pick<Contact, 'first' | 'last' | 'phone' | 'backup' | 'linkedin' | 'state' | 'company' | 'city'>[] }[], now: number): Map<string, string> {
  const d10 = (p?: string) => String(p ?? '').replace(/\D/g, '').slice(-10);
  const li = (u?: string) => String(u ?? '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  const w = (s?: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nm = (c: { first?: string; last?: string; state?: string }) => { const n = `${w(c.first)} ${w(c.last)}`.trim(); return n.includes(' ') ? `${n}|${w(parseState(c.state ?? '')?.name ?? c.state)}` : ''; };
  const byPhone = new Map<string, string>(), byLi = new Map<string, string>(), byName = new Map<string, { name: string; company: string; city: string }[]>();
  for (const a of agents) for (const c of a.contacts) {
    for (const p of [d10(c.phone), d10(c.backup)]) if (p.length === 10 && !byPhone.has(p)) byPhone.set(p, a.name);
    const l = li(c.linkedin); if (l && !byLi.has(l)) byLi.set(l, a.name);
    const n = nm(c); if (n) { const arr = byName.get(n) ?? []; arr.push({ name: a.name, company: w(c.company), city: w(c.city) }); byName.set(n, arr); }
  }
  const out = new Map<string, string>();
  for (const c of lib) {
    if (c.givenTo || isResting(c, now)) continue;
    const p = [d10(c.phone), d10(c.backup)].find(x => x.length === 10 && byPhone.has(x));
    if (p) { out.set(c.id, byPhone.get(p)!); continue; }
    const l = li(c.linkedin); if (l && byLi.has(l)) { out.set(c.id, byLi.get(l)!); continue; }
    const n = nm(c), co = w(c.company), ci = w(c.city);
    const hit = n ? byName.get(n)?.find(x => co ? x.company === co : !!ci && x.city === ci) : undefined;
    if (hit) out.set(c.id, hit.name);
  }
  return out;
}
