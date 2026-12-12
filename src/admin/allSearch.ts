// Admin search across every agent's contacts (George, 2026-11-27: "search ALL leads in ALL agents possession. only me
// as admin"). The server slims each contact to what the search and the results table need. Pure, tested in test/allSearch.test.ts.
import type { Contact } from '../rules/types';
import { smartSearch } from '../search/smart';

export interface SlimContact {
  a: string;            // agent id
  id: string; n: string; p: string; b: string; co: string; j: string; ci: string; st: string; l: string;
  t: string; d: number; ld: number | null; ca: number | null; e?: string;
}

export const toSlim = (c: Contact, agent: string): SlimContact => ({
  a: agent, id: c.id, n: `${c.first ?? ''} ${c.last ?? ''}`.trim(), p: c.phone ?? '', b: c.backup ?? '', co: c.company ?? '', j: c.job ?? '',
  ci: c.city ?? '', st: c.state ?? '', l: c.list ?? '', t: c.tag ?? '', d: c.dials ?? 0, ld: c.lastDialed ?? null, ca: c.callAt ?? null,
  ...(c.email ? { e: c.email } : {}),
});

/** Every word must be found (name, company, job, city, state, list, email); digits match either phone. Best first (src/search/smart.ts). */
export function searchAll(rows: SlimContact[], q: string, agent?: string, limit = 300): { hits: SlimContact[]; total: number; close?: boolean } {
  const pool = agent ? rows.filter(r => r.a === agent) : rows;
  const r = smartSearch(pool, q, x => ({ name: x.n, phone: x.p, backup: x.b, company: x.co, job: x.j, city: x.ci, state: x.st, list: x.l, email: x.e, lastDialed: x.ld }), limit);
  return { hits: r.hits, total: r.total, close: r.close };
}
