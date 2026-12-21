// Hardcard photos (George, 2026-12-01): pictures of a union contact's hardcard, kept with the agent's own data,
// one row per contact (kv key dispatch-hcphoto-<agent>, part = contact id) so opening one contact loads only its photos.
// The demo keeps them in the browser instead.
import { LIVE, db } from './supabase';
import { loadState, saveState } from '../app-store/store';

export const HC_KEY = (agent: string) => `dispatch-hcphoto-${agent}`;
export const HC_MAX = 4;
/** The contact library's photos live under this "agent" (George, 2026-12-20): dispatch-hcphoto-library, part = library id. */
export const LIB_PHOTOS = 'library';

/** Moves a contact's photos to where the contact went (library -> agent, agent -> agent, agent -> library).
 *  Photos already at the new place are kept first. Nothing to move = nothing happens. Returns how many moved. */
export async function moveHcPhotos(from: { agent: string; id: string }, to: { agent: string; id: string }): Promise<number> {
  if (from.agent === to.agent && from.id === to.id) return 0;
  const got = await loadHcPhotos(from.agent, from.id);
  if (!got.length) return 0;
  const have = await loadHcPhotos(to.agent, to.id);
  const all = [...have, ...got.filter(p => !have.includes(p))];
  await saveHcPhotos(to.agent, to.id, all);
  await saveHcPhotos(from.agent, from.id, []);
  return got.length;
}


/** The contacts that have photos (ids only: cheap, for the camera badge and the bulk upload). */
export async function hcPhotoIds(agent: string): Promise<Set<string>> {
  if (!LIVE) return new Set((await loadState<string[]>(`${HC_KEY(agent)}-index`)) ?? []);
  const out = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('kv').select('part').eq('key', HC_KEY(agent)).range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out.add(r.part as string);
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadHcPhotos(agent: string, id: string): Promise<string[]> {
  if (!LIVE) return (await loadState<string[]>(`${HC_KEY(agent)}-${id}`)) ?? [];
  const { data, error } = await db().from('kv').select('value').eq('key', HC_KEY(agent)).eq('part', id).maybeSingle();
  if (error) throw new Error(error.message);
  const v = (data?.value as { photos?: unknown } | undefined)?.photos;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Saves this contact's photos (an empty list removes them). */
export async function saveHcPhotos(agent: string, id: string, photos: string[]): Promise<void> {
  const list = photos.slice(0, HC_MAX);
  if (!LIVE) {
    saveState(`${HC_KEY(agent)}-${id}`, list);
    const idx = new Set((await loadState<string[]>(`${HC_KEY(agent)}-index`)) ?? []);
    if (list.length) idx.add(id); else idx.delete(id);
    saveState(`${HC_KEY(agent)}-index`, [...idx]);
    return;
  }
  if (!list.length) {
    const { error } = await db().from('kv').delete().eq('key', HC_KEY(agent)).eq('part', id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await db().from('kv').upsert({ key: HC_KEY(agent), part: id, owner: agent, value: { photos: list }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
}

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Which contact a photo's file name points to: "Pat Union.jpg", "union_pat-2.png", or a phone number in the name.
 *  Only a single clear match counts. Pure; tested in test/hcPhotos.test.ts. */
export function matchPhotoName<C extends { id: string; first: string; last: string; phone: string; backup: string }>(fileName: string, contacts: C[]): C | null {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '');
  const digits = base.replace(/\D/g, '');
  if (digits.length >= 10) {
    const d10 = digits.slice(-10);
    const byPhone = contacts.filter(c => [c.phone, c.backup].some(p => p && p.replace(/\D/g, '').slice(-10) === d10));
    if (byPhone.length === 1) return byPhone[0];
  }
  const w = new Set(words(base.replace(/\d+/g, ' ')));
  if (!w.size) return null;
  const hits = contacts.filter(c => {
    const f = words(c.first), l = words(c.last);
    return f.length > 0 && l.length > 0 && f.every(x => w.has(x)) && l.every(x => w.has(x));
  });
  return hits.length === 1 ? hits[0] : null;
}
