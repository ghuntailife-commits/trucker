// What our own agents said to an objection on presentations that went on to close (George, 2026-12-12, idea 3).
// Read from the presentation tags (each objection with the client's words and the agent's answer, src/meet/present.ts).
// Answers that turned the objection around on a presentation that sold rank first. Kept 30 minutes per server.
import type { SupabaseClient } from '@supabase/supabase-js';
import { PRES_TYPE, type PresTags } from '../meet/present';
import { OBJECTIONS_LIBRARY, objectionFor, objectionText } from './objections';

export interface TeamAnswer { said: string; client: string; agent: string; at: number; saved: boolean; sold: boolean }
export interface TeamObjection { id: string; label: string; heard: number; turned: number; sold: number; best: TeamAnswer[]; /** presentations that didn't close where it came up (2026-12-17) */ lost?: number }

let cache: { at: number; v: TeamObjection[] } | null = null;

export function rankTeam(rows: { agent: string; at: number; tags: PresTags }[]): TeamObjection[] {
  const by = new Map<string, TeamAnswer[]>();
  const lost = new Map<string, number>();
  for (const r of rows) {
    const sold = r.tags.presOutcome === 'Sold';
    if (!sold) {
      // why it didn't close: each objection counted once per presentation
      const ids = new Set<string>();
      for (const e of r.tags.exchanges ?? []) { const o = objectionFor(e.objection, e.contactSaid); if (o) ids.add(o.id); }
      for (const w of r.tags.whyNot ?? []) { const o = objectionFor('', w); if (o) ids.add(o.id); }
      for (const id of ids) lost.set(id, (lost.get(id) ?? 0) + 1);
    }
    for (const e of r.tags.exchanges ?? []) {
      const o = objectionFor(e.objection, e.contactSaid);
      if (!o || !e.agentSaid?.trim()) continue;
      (by.get(o.id) ?? by.set(o.id, []).get(o.id)!).push({ said: e.agentSaid.trim(), client: (e.contactSaid ?? '').trim(), agent: r.agent, at: r.at, saved: e.result === 'saved', sold });
    }
  }
  return OBJECTIONS_LIBRARY.map(o => {
    const xs = by.get(o.id) ?? [];
    const seen = new Set<string>();
    const best = xs.filter(x => x.saved || x.sold).sort((a, b) => Number(b.sold) * 2 + Number(b.saved) - (Number(a.sold) * 2 + Number(a.saved)) || b.at - a.at)
      .filter(x => { const k = x.said.toLowerCase().slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
    return { id: o.id, label: o.label, heard: xs.length, turned: xs.filter(x => x.saved).length, sold: xs.filter(x => x.sold).length, best, lost: lost.get(o.id) ?? 0 };
  });
}

export async function teamObjections(db: SupabaseClient): Promise<TeamObjection[]> {
  if (cache && Date.now() - cache.at < 1_800_000) return cache.v;
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const rows: { agent: string; at: number; tags: PresTags }[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await db.from('quo_events').select('agent_id,at,ai_tags').eq('type', PRES_TYPE).gte('at', since).not('ai_tags', 'is', null).range(from, from + 999);
    if (error) break;
    for (const r of data ?? []) if ((r.ai_tags as PresTags | null)?.kind === 'presentation') rows.push({ agent: r.agent_id, at: Date.parse(r.at), tags: r.ai_tags as PresTags });
    if (!data || data.length < 1000) break;
  }
  const v = rankTeam(rows);
  cache = { at: Date.now(), v };
  return v;
}

/** One source per objection for Spotter: the library's responses plus what closed for our team. */
export function objectionDocs(team: TeamObjection[], hidden: string[] = []): { title: string; text: string }[] {
  const h = new Set(hidden);
  return OBJECTIONS_LIBRARY.map(o0 => {
    // starter lines George hid on Spotter > Rebuttals > See all (2026-12-17) are left out
    const o = { ...o0, responses: o0.responses.filter((_, i) => !h.has(`${o0.id}:${i}`)) };
    const t = team.find(x => x.id === o.id);
    const ours = t?.best.length ? `\n\nFrom our team's presentations (heard ${t.heard} times, turned around ${t.turned}, on presentations that sold ${t.sold}):\n${t.best.map(b => `- ${b.agent}${b.sold ? ' (sold)' : ''}: "${b.said}"${b.client ? ` (client said: "${b.client}")` : ''}`).join('\n')}` : '';
    return { title: `Objection library: ${o.label}`, text: objectionText(o) + ours };
  });
}

/** Short version for the coach's prompts. */
export function objectionsBrief(team: TeamObjection[]): string {
  return OBJECTIONS_LIBRARY.map(o => {
    const t = team.find(x => x.id === o.id);
    return `- ${o.label}: ${o.responses.slice(0, 2).map(r => `"${r.say}"`).join(' / ')}${t?.best[0] ? ` | Our team (closed): "${t.best[0].said}"` : ''}`;
  }).join('\n');
}
