// Reading and saving the team's rebuttals (kv dispatch-rebuttals), plus the Spotter source that mirrors them.
import { adminDb } from '../live/server';
import { ARC_KEY } from '../arc/kb';
import { REB_KEY, REB_SOURCE, rebuttalsText, type RebStore } from './rebuttals';

type Db = ReturnType<typeof adminDb>;

export async function loadRebuttals(db: Db): Promise<RebStore> {
  const { data } = await db.from('kv').select('value').eq('key', REB_KEY).eq('part', 'all').maybeSingle();
  const v = data?.value as RebStore | undefined;
  return { items: Array.isArray(v?.items) ? v.items : [], hidden: Array.isArray(v?.hidden) ? v.hidden.filter(x => typeof x === 'string') : [] };
}

export async function storeRebuttals(db: Db, s: RebStore, by: string) {
  const stamp = new Date().toISOString();
  const { error } = await db.from('kv').upsert({ key: REB_KEY, part: 'all', owner: 'shared', value: s, updated_at: stamp }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
  // the same rebuttals as one Spotter source, so Ask Spotter can quote them
  const text = rebuttalsText(s);
  if (!text) await db.from('kv').delete().eq('key', ARC_KEY).eq('part', REB_SOURCE);
  else {
    const src = { id: 'rebuttals', title: "Our team's rebuttals", from: 'our team', text, at: Date.now(), by };
    const { error: e2 } = await db.from('kv').upsert({ key: ARC_KEY, part: REB_SOURCE, owner: 'shared', value: src, updated_at: stamp }, { onConflict: 'key,part' });
    if (e2) throw new Error(e2.message);
  }
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: stamp }, { onConflict: 'key,part' });
}

