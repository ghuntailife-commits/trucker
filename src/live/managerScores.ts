import { db } from './supabase';
import { PRES_TYPE, type PresTags } from '../meet/present';
import type { Meeting } from '../coach/manager';

// Keep the signed-in user's RLS scope and avoid fetching transcripts or phone numbers.
export async function managerScores(end: number): Promise<Meeting[]> {
  const rows: Meeting[] = [];
  const ids = new Set<string>();
  const since = new Date(end - 30 * 86400000).toISOString();
  for (;;) {
    const { data, count, error } = await db()
      .from('quo_events')
      .select('id,agent_id,at,ai_note,ai_tags,doc:payload->>doc', { count: 'exact' })
      .eq('type', PRES_TYPE)
      .gte('at', since)
      .lte('at', new Date(end).toISOString())
      .not('ai_tags', 'is', null)
      .order('at', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + 199);
    if (error || !data || count === null) throw new Error('Could not load scorecards');
    for (const r of data) {
      if (ids.has(r.id)) throw new Error('Scorecards changed during loading');
      ids.add(r.id);
      rows.push({
        id: r.id,
        agentId: r.agent_id ?? '',
        at: Date.parse(r.at),
        note: r.ai_note ?? '',
        tags: r.ai_tags as PresTags,
        doc: r.doc || undefined,
        title: '',
        phone: '',
      });
    }
    if (rows.length === count) return rows;
    if (!data.length || rows.length > count) throw new Error('Incomplete scorecards');
  }
}
