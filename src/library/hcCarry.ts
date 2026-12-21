// Hardcard photos left behind (George, 2026-12-20: "retrofit it so hardcards currently on agents' lists behave the same
// way"). Before photos travelled with their contact, a hardcard sent back to the library, or moved to another agent,
// left its photos on the old agent under an id that is no longer on their list. This finds where each of those
// contacts lives now, so the photos can follow. Pure; tested in test/hcCarry.test.ts.
import type { LibraryContact, Handout } from './library';
import type { LogEvent } from '../rules/types';
import { digits10, norm } from '../contacts/phones';

export type PhotoHome = { libId: string; agent?: string; contactId?: string };

/** For each orphan photo id on this agent: the library contact it became, and the agent + contact it was handed to since, if any. */
export function orphanPhotoHomes(orphans: string[], agent: string, lib: LibraryContact[], handouts: Handout[], log: Pick<LogEvent, 'contactId' | 'first' | 'last' | 'phone' | 'list'>[]): Map<string, PhotoHome> {
  const out = new Map<string, PhotoHome>();
  if (!orphans.length) return out;
  const fromHandout = new Map<string, string>();   // this agent's contact id -> library id
  for (const h of handouts) if (h.agent === agent) for (const it of h.items) fromHandout.set(it.contactId, it.libId);
  const who = new Map<string, Pick<LogEvent, 'first' | 'last' | 'phone' | 'list'>>();
  for (const e of log) if (e.contactId && !who.has(e.contactId)) who.set(e.contactId, e);
  const byPhone = new Map<string, LibraryContact[]>(), byName = new Map<string, LibraryContact[]>();
  for (const c of lib) {
    for (const p of [c.phone, c.backup]) { const d = digits10(p); if (d.length === 10) byPhone.set(d, [...(byPhone.get(d) ?? []), c]); }
    const n = `${norm(c.first)}|${norm(c.last)}`; if (n !== '|') byName.set(n, [...(byName.get(n) ?? []), c]);
  }
  const libById = new Map(lib.map(c => [c.id, c]));
  for (const id of orphans) {
    let libId = fromHandout.get(id);
    if (!libId) {
      const e = who.get(id);
      if (!e || e.list !== 'Hardcards') continue;
      const d = digits10(e.phone);
      const hits = (d.length === 10 ? byPhone.get(d) : undefined) ?? byName.get(`${norm(e.first)}|${norm(e.last)}`) ?? [];
      if (hits.length !== 1) continue;
      libId = hits[0].id;
    }
    const lc = libById.get(libId);
    if (!lc) continue;
    if (!lc.givenTo) { out.set(id, { libId }); continue; }
    // handed out again since: follow it to whoever has it now (the newest send of that library contact)
    const h = [...handouts].reverse().find(x => !x.undoneAt && x.items.some(it => it.libId === libId));
    const it = h?.items.find(x => x.libId === libId);
    if (h && it && !(h.agent === agent && it.contactId === id)) out.set(id, { libId, agent: h.agent, contactId: it.contactId });
  }
  return out;
}
