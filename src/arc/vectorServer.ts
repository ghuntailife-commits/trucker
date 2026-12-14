// Server side of meaning-based search (src/arc/vectors.ts): Voyage AI calls and keeping the fingerprints current.
import type { SupabaseClient } from '@supabase/supabase-js';
import { chunk, type ArcDoc } from './kb';
import { VEC_DIM, VEC_KEY, VEC_MODEL, docSig, pack, unit, vecPart, type DocVecs } from './vectors';

export const vectorsOn = () => !!process.env.VOYAGE_API_KEY;

async function voyage(input: string[], type: 'document' | 'query'): Promise<number[][]> {
  const r = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, model: VEC_MODEL, input_type: type, output_dimension: VEC_DIM }),
  });
  const j = await r.json().catch(() => ({})) as { data?: { embedding: number[]; index: number }[]; detail?: string };
  if (!r.ok || !j.data) throw new Error(`Voyage: ${j.detail ?? r.status}`);
  return j.data.sort((a, b) => a.index - b.index).map(d => d.embedding);
}

/** The questions' fingerprints, or nulls (no key, or Voyage didn't answer in 4 seconds: word search alone then). */
export async function queryVecs(qs: string[]): Promise<(Float32Array | null)[]> {
  const none = qs.map(() => null);
  if (!vectorsOn() || !qs.length) return none;
  try {
    const v = await Promise.race([voyage(qs.map(q => q.slice(0, 4000) || '-'), 'query'), new Promise<null>(res => setTimeout(() => res(null), 4000))]);
    return v ? v.map(unit) : none;
  } catch { return none; }
}
export const queryVec = async (q: string) => (await queryVecs([q]))[0];

/** How many sources have fingerprints. */
export async function vecCount(db: SupabaseClient): Promise<number> {
  const { count } = await db.from('kv').select('part', { count: 'exact', head: true }).eq('key', VEC_KEY);
  return count ?? 0;
}

export async function loadVecs(db: SupabaseClient): Promise<Map<string, DocVecs>> {
  const out = new Map<string, DocVecs>();
  for (let from = 0; ; from += 200) {
    const { data, error } = await db.from('kv').select('part,value').eq('key', VEC_KEY).range(from, from + 199);
    if (error) break;
    for (const r of data ?? []) out.set(r.part, r.value as DocVecs);
    if (!data || data.length < 200) break;
  }
  return out;
}

/** Fingerprints sources that are new or changed, until the time runs out. Returns how many sources are left. */
export async function syncVecs(db: SupabaseClient, docs: ArcDoc[], ms: number): Promise<{ done: number; left: number; error?: string }> {
  if (!vectorsOn()) return { done: 0, left: 0, error: 'VOYAGE_API_KEY is not set on Vercel.' };
  const start = Date.now();
  const have = await loadVecs(db);
  const parts = new Map(docs.map(d => [vecPart(chunk([d]).map(c => c.text)), d]));
  const todo = [...parts].filter(([p]) => !have.has(p)).map(([, d]) => d);
  let done = 0;
  for (const d of todo) {
    if (Date.now() - start > ms) break;
    const texts = chunk([d]).map(c => `${d.title}\n${c.text}`);
    const v: string[] = [];
    for (let i = 0; i < texts.length; i += 96) v.push(...(await voyage(texts.slice(i, i + 96), 'document')).map(pack));
    const sig = docSig(chunk([d]).map(c => c.text));
    const value: DocVecs = { title: d.title, sig, v };
    const { error } = await db.from('kv').upsert({ key: VEC_KEY, part: `s:${sig}`, owner: 'shared', value, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    if (error) return { done, left: todo.length - done, error: error.message };
    done++;
  }
  // sources that are gone
  const gone = [...have.keys()].filter(p => !parts.has(p));
  if (gone.length) await db.from('kv').delete().eq('key', VEC_KEY).in('part', gone);
  return { done, left: todo.length - done };
}
