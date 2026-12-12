// Everything Dispatch has heard from one contact: presentations, call transcripts and notes (from the coach's
// "Ask your calls", 2026-12-02; also used by Ask ARC, 2026-12-12). Newest first.
import type { SupabaseClient } from '@supabase/supabase-js';
import { transcriptText } from '../quo/events';
import { PRES_TYPE } from '../meet/present';
import { MEET_TEXT_KEY } from './search';
import type { AskSource } from './ask';
import { digits10 } from '../contacts/phones';
import type { Contact } from '../rules/types';

const DAY = 86_400_000;

export async function gatherSources(db: SupabaseClient, owner: string, c: Contact): Promise<AskSource[]> {
  const phones = new Set([digits10(c.phone), digits10(c.backup)].filter(d => d.length === 10));
  const since = new Date(Date.now() - 400 * DAY).toISOString();
  const sources: AskSource[] = [];

  // 2. presentations: by the contact's number, or a Meet title with their name (instant meetings have no number)
  const { data: pres } = await db.from('quo_events').select('id,at,phone,payload').eq('agent_id', owner).eq('type', PRES_TYPE).gte('at', since).limit(2000);
  const first = c.first.trim().toLowerCase(), last = c.last.trim().toLowerCase();
  const mine = (pres ?? []).filter(p => {
    const pl = (p.payload ?? {}) as { title?: string; contactId?: string };
    if (pl.contactId === c.id || phones.has(digits10(p.phone ?? ''))) return true;
    const t = String(pl.title ?? '').toLowerCase();
    return !p.phone && first.length > 1 && t.includes(first) && (!last || t.includes(last));
  });
  if (mine.length) {
    const { data: texts } = await db.from('kv').select('part,value').eq('key', MEET_TEXT_KEY(owner)).in('part', mine.map(p => p.id));
    const byId = new Map((texts ?? []).map(t => [t.part as string, String((t.value as { t?: string })?.t ?? '')]));
    for (const p of mine) {
      const t = byId.get(p.id);
      const pl = (p.payload ?? {}) as { title?: string; doc?: string };
      if (t) sources.push({ kind: 'pres', at: Date.parse(p.at), label: pl.title || 'Presentation', text: t, doc: pl.doc || undefined });
    }
  }

  // 3. call transcripts on their numbers
  const ids: string[] = [];
  for (let from = 0; from < 40_000 && phones.size; from += 1000) {
    const { data, error } = await db.from('quo_events').select('id,phone').eq('agent_id', owner).eq('type', 'call.transcript.completed').gte('at', since).range(from, from + 999);
    if (error) break;
    for (const r of data ?? []) if (phones.has(digits10(r.phone ?? ''))) ids.push(r.id);
    if ((data ?? []).length < 1000) break;
  }
  if (ids.length) {
    const { data: calls } = await db.from('quo_events').select('id,at,payload').in('id', ids.slice(0, 40));
    for (const r of calls ?? []) { const t = transcriptText(r.payload, ''); if (t.trim()) sources.push({ kind: 'call', at: Date.parse(r.at), label: 'Phone call', text: t }); }
  }

  // 4. their notes
  if (c.notes?.trim()) sources.push({ kind: 'notes', at: 0, label: 'Contact notes', text: c.notes.split(' | ').join('\n') });
  sources.sort((a, b) => b.at - a.at);
  return sources;
}
