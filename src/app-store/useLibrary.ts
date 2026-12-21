'use client';
// The contact library in the demo: kept in this browser. Sending to the signed-in agent goes straight into their lists
// (one Undo step); sending to anyone else lands in their inbox and joins their lists the next time their screen opens.
// With the database connected this is the library_contacts table (migration 0006) and the send is one transaction.
import {blockedRows} from '../suppression/client';
import { writeNow } from '../live/kvStore';
import { LIVE } from '../live/supabase';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIB_PHOTOS, moveHcPhotos } from '../live/hcPhotos';
import type { Contact } from '../rules/types';
import type { AgentId } from '../team/agents';
import { applyHandout, undoHandout, mergeReturns, type HandoutLine, type LibraryState, type LibraryContact, type Recipient } from '../library/library';
import { demoLibrary } from '../library/demoLibrary';
import { loadState, saveState } from './store';
import { loadAgentData } from './useTeam';
import { returnKey, type Returned } from './libraryReturns';
import { addNote } from '../rules/engine';
import { tagKind } from '../rules/tags';
import { REST_RULES } from '../library/resting';

const KEY = 'dispatch-library-v1';
export interface Inbox { contacts: Contact[]; removed: string[]; [k: string]: unknown }
export const inboxKey = (agent: AgentId) => `dispatch-inbox-${agent}`;

export function useLibrary(me: AgentId, mine: { contacts: Contact[]; batch: (label: string, change: { added?: Contact[]; removed?: string[] }, message: string) => void }, tz: string, admin = false, agentIds: string[] = []) {
  const [loaded, setSt] = useState<LibraryState | null>(null);
  const st = admin ? loaded : null;
  const stRef = useRef(st); stRef.current = st;
  /** Hardcard photos follow the contact (George, 2026-12-20). Runs after the move is saved; a failure only costs the photo. */
  const carryPhotos = (moves: { from: { agent: string; id: string }; to: { agent: string; id: string } }[]) => {
    if (!moves.length) return;
    void (async () => { for (const m of moves) await moveHcPhotos(m.from, m.to).catch(e => console.warn('hardcard photo move', e)); })();
  };
  useEffect(() => {
    if (!admin) { setSt(null); return; }
    let live = true;
    loadState<LibraryState>(KEY).then(got => { if (live) setSt(got && got.v === 1 ? got : { v: 1, contacts: LIVE ? [] : demoLibrary(tz), handouts: [] }); });
    return () => { live = false; };
  }, [tz, admin]);

  /** Contacts agents sent back from their lists (admin only): taken into the library, then the boxes are emptied. */
  const pulling = useRef(false);
  const pullReturns = useCallback(async () => {
    if (pulling.current || !stRef.current) return 0;
    pulling.current = true;
    try {
      if (!admin || !agentIds.length) return 0;
      const boxes = await Promise.all(agentIds.map(a => loadState<{ items: Returned[] }>(returnKey(a)).then(b => ({ a, items: b?.items ?? [] })).catch(() => ({ a, items: [] as Returned[] }))));
      const items = boxes.flatMap(b => b.items);
      if (!items.length) return 0;
      const t = Date.now(), cur = stRef.current;
      if (!cur) return 0;
      const m = mergeReturns(cur, items, i => `lib-r${t.toString(36)}-${i}`);
      setSt(m.state);
      // Persist the merged contacts before acknowledging the corresponding returns.
      if (LIVE) await writeNow(KEY, m.state);
      for (const b of boxes) if (b.items.length) {
        const key = returnKey(b.a);
        const merged = new Set(b.items.map(i => JSON.stringify([i.contact.id,i.at])));
        const latest = await loadState<{items: Returned[]}>(key);
        if (!latest) continue;
        const items = latest.items.filter(i => !merged.has(JSON.stringify([i.contact.id,i.at])));
        if (LIVE) await writeNow(key, {items});
        else await saveState(key, {items});
      }
      carryPhotos(m.links.filter(l => l.hardcard && l.by).map(l => ({ from: { agent: l.by, id: l.contactId }, to: { agent: LIB_PHOTOS, id: l.libId } })));
      return items.length;
    } catch (error) {
      console.warn('Library return sync failed', error);
      return 0;
    } finally { pulling.current = false; }
  }, [admin, agentIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (st) void pullReturns(); }, [!!st]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (st) saveState(KEY, st); }, [st]);

  /** The agent's contacts as they stand, for the duplicate check. */
  const contactsOf = useCallback(async (id: AgentId, now: number): Promise<Contact[]> => {
    if (id === me) return mine.contacts;
    if (!admin) return [];
    const [data, inbox] = await Promise.all([loadAgentData(id, now, tz), loadState<Inbox>(inboxKey(id))]);
    const gone = new Set(inbox?.removed ?? []);
    return [...data.contacts, ...(inbox?.contacts ?? [])].filter(c => !gone.has(c.id));
  }, [me, mine.contacts, tz, admin]);

  const send = useCallback(async (plan: HandoutLine[], to: Recipient & { id: AgentId }, now: number) => {
    if (!st) return 0;
    const batchContacts=plan.flatMap(l=>l.ok && l.contact?[l.contact]:[]);
    if ((await blockedRows(batchContacts).catch(()=>new Set(batchContacts))).size) return 0;
    const r = applyHandout(st, plan, to, now, `h-${now.toString(36)}`);
    if (!r.added.length || r.added.length !== plan.filter(line => line.ok && line.contact).length) return 0;
    // take them off any other agent who had them but had not called them yet (checkOtherAgents)
    const moves = new Map<AgentId, string[]>();
    for (const l of plan) if (l.ok && l.contact) for (const m of l.moveFrom ?? []) moves.set(m.agent as AgentId, [...(moves.get(m.agent as AgentId) ?? []), m.contactId]);
    for (const [who, ids] of moves) {
      if (who === me) mine.batch('Given to another agent', { removed: ids }, `${ids.length} contacts moved to ${to.name}.`);
      else {
        const inbox = (await loadState<Inbox>(inboxKey(who))) ?? { contacts: [], removed: [] };
        const rm = new Set(ids);
        await saveState(inboxKey(who), { ...inbox, contacts: inbox.contacts.filter(c => !rm.has(c.id)), removed: [...inbox.removed, ...ids] });
      }
    }
    // photos: the library's, or the uncalled copy's on the agent it was taken off
    const hcLib = new Set(st.contacts.filter(c => c.hardcard).map(c => c.id));
    carryPhotos([
      ...r.handout.items.filter(it => hcLib.has(it.libId)).map(it => ({ from: { agent: LIB_PHOTOS, id: it.libId }, to: { agent: to.id, id: it.contactId } })),
      ...plan.filter(l => l.ok && l.contact && l.contact.list === 'Hardcards').flatMap(l => (l.moveFrom ?? []).map(m => ({ from: { agent: m.agent, id: m.contactId }, to: { agent: to.id, id: l.contact!.id } }))),
    ]);
    if (to.id === me) mine.batch('Contacts from the library', { added: r.added }, `${r.added.length} contacts added from the library.`);
    else {
      const inbox = (await loadState<Inbox>(inboxKey(to.id))) ?? { contacts: [], removed: [] };
      await saveState(inboxKey(to.id), { ...inbox, contacts: [...inbox.contacts, ...r.added.map(c => ({ ...c, addedAt: c.addedAt ?? Date.now() }))] });
    }
    setSt(r.state);
    return r.added.length;
  }, [st, me, mine]);

  const undo = useCallback(async (handoutId: string, now: number) => {
    if (!st) return { back: 0, kept: [] as string[] };
    const h = st.handouts.find(x => x.id === handoutId);
    if (!h) return { back: 0, kept: [] };
    const theirs = await contactsOf(h.agent as AgentId, now);
    const u = undoHandout(st, handoutId, theirs, now);
    if (h.agent === me) { if (u.remove.length) mine.batch('Undo library send', { removed: u.remove }, `${u.remove.length} contacts went back to the library.`); }
    else {
      const inbox = (await loadState<Inbox>(inboxKey(h.agent as AgentId))) ?? { contacts: [], removed: [] };
      const rm = new Set(u.remove), still = inbox.contacts.filter(c => !rm.has(c.id));
      const merged = u.remove.filter(id => !inbox.contacts.some(c => c.id === id));
      await saveState(inboxKey(h.agent as AgentId), { ...inbox, contacts: still, removed: [...inbox.removed, ...merged] });
    }
    setSt(u.state);
    const back = new Set(u.remove), hcLib = new Set(st.contacts.filter(c => c.hardcard).map(c => c.id));
    carryPhotos(h.items.filter(it => back.has(it.contactId) && hcLib.has(it.libId)).map(it => ({ from: { agent: h.agent, id: it.contactId }, to: { agent: LIB_PHOTOS, id: it.libId } })));
    return { back: h.items.length - u.kept.length, kept: u.kept };
  }, [st, me, mine, contactsOf]);

  /** Moves contacts from one agent to another (planTransfer). Removes them from the first, adds them to the second. */
  const transfer = useCallback(async (from: AgentId, to: AgentId, toName: string, lines: { id: string; ok: boolean; contact?: Contact }[]) => {
    if (!admin || !stRef.current) return 0;
    const ok = lines.filter(l => l.ok && l.contact && tagKind(l.contact.tag) !== 'dnc' && l.contact.status !== 'Do Not Call' && !l.contact.returnOutcome);
    if (!ok.length) return 0;
    const ids = ok.map(l => l.id), add = ok.map(l => l.contact!);
    if ((await blockedRows(add).catch(()=>new Set(add))).size) return 0;
    if (from === me) mine.batch('Moved to another agent', { removed: ids }, `${ids.length} contacts moved to ${toName}.`);
    else {
      const inbox = (await loadState<Inbox>(inboxKey(from))) ?? { contacts: [], removed: [] };
      const rm = new Set(ids);
      await saveState(inboxKey(from), { ...inbox, contacts: inbox.contacts.filter(c => !rm.has(c.id)), removed: [...inbox.removed, ...ids] });
    }
    carryPhotos(ok.filter(l => l.contact!.list === 'Hardcards').map(l => ({ from: { agent: from, id: l.id }, to: { agent: to, id: l.contact!.id } })));
    if (to === me) mine.batch('Moved from another agent', { added: add }, `${add.length} contacts added.`);
    else {
      const inbox = (await loadState<Inbox>(inboxKey(to))) ?? { contacts: [], removed: [] };
      await saveState(inboxKey(to), { ...inbox, contacts: [...inbox.contacts, ...add] });
    }
    return ok.length;
  }, [me, mine, admin]);

  /** An agent leaves Dispatch (George, 2026-12-20): their contacts come back to the library's Aged tab with notes and
   *  history. Sold clients stay on the agent's record so their sales and policy history keep their home. */
  const retire = useCallback(async (from: AgentId, fromName: string, now: number) => {
    const cur = stRef.current;
    if (!admin || !cur || from === me) return { moved: 0, kept: 0 };
    const all = await contactsOf(from, now);
    const go = all.filter(c => tagKind(c.tag) !== 'sold'), kept = all.length - go.length;
    if (!go.length) return { moved: 0, kept };
    const day = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).format(now);
    const items = go.map(c => ({ contact: { ...c, notes: addNote(c.notes, `${day}: Back to the library, ${fromName} left Dispatch`) }, by: from, byName: fromName, at: now,
      reason: `${fromName} left Dispatch`, restUntil: now + REST_RULES.days * 86_400_000 }));
    const m = mergeReturns(cur, items, i => `lib-r${now.toString(36)}-x${i}`);
    setSt(m.state);
    const inbox = (await loadState<Inbox>(inboxKey(from))) ?? { contacts: [], removed: [] };
    const rm = new Set(go.map(c => c.id));
    await saveState(inboxKey(from), { ...inbox, contacts: inbox.contacts.filter(c => !rm.has(c.id)), removed: [...inbox.removed, ...rm] });
    carryPhotos(m.links.filter(l => l.hardcard && l.by).map(l => ({ from: { agent: l.by, id: l.contactId }, to: { agent: LIB_PHOTOS, id: l.libId } })));
    return { moved: go.length, kept };
  }, [admin, me, contactsOf, tz]);

  /** Adds contacts to the library (after a previewed CSV import or the Lead Library move). */
  const addToLibrary = useCallback((cs: LibraryContact[]) => setSt(x => x ? { ...x, contacts: [...x.contacts, ...cs] } : x), []);

  /** Edit one library contact, or delete some (George, 2026-12-03). Deleting only takes them out of the library: a
   *  contact already given to an agent stays on that agent's list. */
  const editContact = useCallback((id: string, patch: Partial<LibraryContact>) => setSt(x => x ? { ...x, contacts: x.contacts.map(c => c.id === id ? { ...c, ...patch, id } : c) } : x), []);
  /** Marks library contacts as given to the agent already working them (id -> agent name). */
  const markGiven = useCallback((who: Map<string, string>, at: number) => { if (!who.size) return;
    setSt(x => x ? { ...x, contacts: x.contacts.map(c => who.has(c.id) && !c.givenTo ? { ...c, givenTo: who.get(c.id)!, givenAt: at } : c) } : x); }, []);
  const markHardcard = useCallback((ids: string[]) => { if (!ids.length) return; const on = new Set(ids); setSt(x => x ? { ...x, contacts: x.contacts.map(c => on.has(c.id) && !c.hardcard ? { ...c, hardcard: true } : c) } : x); }, []);
  const removeContacts = useCallback((ids: string[]) => { const gone = new Set(ids); setSt(x => x ? { ...x, contacts: x.contacts.filter(c => !gone.has(c.id)) } : x); }, []);

  return { ready: !!st, pullReturns, editContact, markGiven, markHardcard, removeContacts, lib: st?.contacts ?? [], handouts: st?.handouts ?? [], send, undo, contactsOf, addToLibrary, transfer, retire,
    resetLibrary: () => setSt({ v: 1, contacts: demoLibrary(tz), handouts: [] }) };
}
export type Library = ReturnType<typeof useLibrary>;
