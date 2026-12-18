// Server side of Ask ARC: read the sources from kv (kept for 10 minutes per server) and their search index.
import type { SupabaseClient } from '@supabase/supabase-js';
import { objectionDocs, teamObjections } from '../coach/teamRebuttals';
import { ARC_KEY, buildIndex, type ArcDoc, type ArcIndex } from './kb';
import { loadVecs } from './vectorServer';
import { docSig, unpack } from './vectors';

export interface ArcMeta { count: number; updatedAt: number; by?: string }
let cache: { at: number; stamp: number; docs: ArcDoc[]; ix: ArcIndex } | null = null;

export async function loadArc(db: SupabaseClient): Promise<{ docs: ArcDoc[]; ix: ArcIndex; meta: ArcMeta | null }> {
  const { data: m } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  const meta = (m?.value as ArcMeta | undefined) ?? null;
  const stamp = meta?.updatedAt ?? 0;
  if (cache && cache.stamp === stamp && Date.now() - cache.at < 600_000) return { docs: cache.docs, ix: cache.ix, meta };
  const docs: ArcDoc[] = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await db.from('kv').select('part,value').eq('key', ARC_KEY).or('part.like.d:%,part.like.g:%,part.like.u:%,part.like.f:%,part.like.w:%').order('part').range(from, from + 199);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const v = r.value as ArcDoc & { by?: string; video?: string }, part = String(r.part);
      // what George pasted in "Add to Spotter" and the team's rebuttals: 't', so sales answers always read them (2026-12-17)
      if (v?.title) docs.push({ ...v, from: part.startsWith('u:') && v.by && !v.video ? 't' : part[0] });
    }
    if (!data || data.length < 200) break;
  }
  docs.sort((a, b) => a.title.localeCompare(b.title));
  // the objection library with our team's answers that closed (src/coach/teamRebuttals.ts)
  const { data: rb } = await db.from('kv').select('value').eq('key', 'dispatch-rebuttals').eq('part', 'all').maybeSingle();
  const hidden = ((rb?.value as { hidden?: string[] } | undefined)?.hidden ?? []).filter(x => typeof x === 'string');
  docs.push(...objectionDocs(await teamObjections(db).catch(() => []), hidden));
  const ix = buildIndex(docs);
  // meaning fingerprints for the passages Voyage has read (src/arc/vectors.ts)
  const vecs = await loadVecs(db).catch(() => new Map());
  if (vecs.size) {
    const byDoc = new Map<number, number[]>();
    ix.chunks.forEach((c, i) => { const l = byDoc.get(c.doc) ?? []; l.push(i); byDoc.set(c.doc, l); });
    ix.vecs = ix.chunks.map(() => null);
    for (const [, idx] of byDoc) {
      const got = vecs.get(`s:${docSig(idx.map(i => ix.chunks[i].text))}`);
      if (got && got.v.length === idx.length) idx.forEach((i, k) => { ix.vecs![i] = unpack(got.v[k]); });
    }
  }
  cache = { at: Date.now(), stamp, docs, ix };
  return { docs, ix: cache.ix, meta };
}
