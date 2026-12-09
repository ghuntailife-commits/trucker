// Changes the admin makes on another agent's Dispatch travel through that agent's inbox (George, 2026-11-27: "make it
// so that I can add leads and such to their dispatch while they're there"). The agent's own screen applies them, so
// neither side saves over the other. Pure, tested in test/inbox.test.ts.
import type { Contact, LogEvent } from '../rules/types';

export interface Inbox<S = unknown, N = unknown> {
  contacts: Contact[];        // added
  removed: string[];
  changed?: Contact[];        // edited by the admin: replace the agent's copy (older screens; new ones send patches)
  /** Only the fields the admin changed (George, 2026-12-09): a whole-contact copy from an admin screen opened hours
   *  earlier undid the agent's newer results and appointments on that contact. */
  patches?: { id: string; set: Partial<Contact>; unset?: string[] }[];
  events?: LogEvent[];        // history lines the admin's changes wrote
  sales?: S[]; noSales?: N[];
}

type State<S, N> = { contacts: Contact[]; log: LogEvent[]; sales: S[]; noSales: N[] };

/** What changed between two copies of an agent's data (by contact id; history, sales and no-sales by what was added). */
export function diffState<S, N>(a: State<S, N>, b: State<S, N>): Inbox<S, N> {
  const before = new Map(a.contacts.map(c => [c.id, c]));
  const now = new Set(b.contacts.map(c => c.id));
  const contacts: Contact[] = [], patches: NonNullable<Inbox['patches']> = [];
  for (const c of b.contacts) {
    const o = before.get(c.id);
    if (!o) contacts.push(c);
    else if (o !== c && JSON.stringify(o) !== JSON.stringify(c)) {
      const set: Record<string, unknown> = {}, unset: string[] = [];
      const oo = o as unknown as Record<string, unknown>, cc = c as unknown as Record<string, unknown>;
      for (const k of new Set([...Object.keys(oo), ...Object.keys(cc)])) {
        if (JSON.stringify(oo[k]) === JSON.stringify(cc[k])) continue;
        if (cc[k] === undefined) unset.push(k); else set[k] = cc[k];
      }
      patches.push({ id: c.id, set: set as Partial<Contact>, ...(unset.length ? { unset } : {}) });
    }
  }
  const removed = a.contacts.filter(c => !now.has(c.id)).map(c => c.id);
  const added = <T>(x: T[], y: T[]) => (y.length > x.length ? y.slice(x.length) : []);
  return { contacts, removed, patches, events: added(a.log, b.log), sales: added(a.sales, b.sales), noSales: added(a.noSales, b.noSales) };
}

export const isEmpty = (i: Inbox | null | undefined) => !i || !(i.contacts?.length || i.removed?.length || i.changed?.length || i.patches?.length || i.events?.length || i.sales?.length || i.noSales?.length);

/** Adds new changes to what is already waiting; a later edit of the same contact wins. */
export function mergeInbox<S, N>(box: Inbox<S, N> | null | undefined, add: Inbox<S, N>): Inbox<S, N> {
  const b = box ?? { contacts: [], removed: [] };
  const gone = new Set([...(b.removed ?? []), ...add.removed]);
  const byId = <T extends { id: string }>(xs: T[]) => [...new Map(xs.map(x => [x.id, x])).values()];
  return {
    contacts: byId([...(b.contacts ?? []), ...add.contacts].filter(c => !gone.has(c.id))),
    removed: [...gone],
    changed: byId([...(b.changed ?? []), ...(add.changed ?? [])].filter(c => !gone.has(c.id))),
    patches: mergePatches([...(b.patches ?? []), ...(add.patches ?? [])]).filter(x => !gone.has(x.id)),
    events: [...(b.events ?? []), ...(add.events ?? [])],
    sales: [...(b.sales ?? []), ...(add.sales ?? [])],
    noSales: [...(b.noSales ?? []), ...(add.noSales ?? [])],
  };
}

/** Several patches for one contact become one; later fields win. */
function mergePatches(xs: NonNullable<Inbox['patches']>): NonNullable<Inbox['patches']> {
  const m = new Map<string, { id: string; set: Partial<Contact>; unset?: string[] }>();
  for (const x of xs) {
    const p = m.get(x.id);
    if (!p) { m.set(x.id, { id: x.id, set: { ...x.set }, ...(x.unset?.length ? { unset: [...x.unset] } : {}) }); continue; }
    const unset = new Set((p.unset ?? []).filter(k => !(k in x.set)));
    for (const k of x.unset ?? []) unset.add(k);
    const set = { ...p.set, ...x.set } as Record<string, unknown>;
    for (const k of x.unset ?? []) delete set[k];
    m.set(x.id, { id: x.id, set: set as Partial<Contact>, ...(unset.size ? { unset: [...unset] } : {}) });
  }
  return [...m.values()];
}

/** Applies waiting changes to the agent's data. New contacts join the end of today's order. */
export function applyInbox<T extends State<S, N> & { savedOrder: string[] }, S, N>(s: T, inbox: Inbox<S, N>, prep: (c: Contact) => Contact = c => c): T {
  if (isEmpty(inbox)) return s;
  const gone = new Set(inbox.removed ?? []);
  const have = new Set(s.contacts.map(c => c.id));
  const changed = new Map((inbox.changed ?? []).map(c => [c.id, prep(c)]));
  const patch = new Map((inbox.patches ?? []).map(x => [x.id, x]));
  const patched = (c: Contact): Contact => {
    const x = patch.get(c.id); if (!x) return c;
    const out = { ...c, ...x.set } as Record<string, unknown>;
    for (const k of x.unset ?? []) delete out[k];
    return prep(out as unknown as Contact);
  };
  const stamp = Date.now();   // date assigned, when the sender didn't set it
  const add = (inbox.contacts ?? []).filter(c => !have.has(c.id) && !gone.has(c.id)).map(prep).map(c => (c.addedAt ? c : { ...c, addedAt: stamp }));
  const seen = new Set(s.log.map(e => `${e.at}|${e.contactId}|${e.kind}`));
  const events = (inbox.events ?? []).filter(e => !seen.has(`${e.at}|${e.contactId}|${e.kind}`));
  return { ...s,
    contacts: [...s.contacts.filter(c => !gone.has(c.id)).map(c => patched(changed.get(c.id) ?? c)), ...add],
    savedOrder: [...s.savedOrder.filter(id => !gone.has(id)), ...add.map(c => c.id)],
    log: events.length ? [...s.log, ...events].sort((a, b) => a.at - b.at) : s.log,
    sales: inbox.sales?.length ? [...s.sales, ...inbox.sales] : s.sales,
    noSales: inbox.noSales?.length ? [...s.noSales, ...inbox.noSales] : s.noSales };
}
