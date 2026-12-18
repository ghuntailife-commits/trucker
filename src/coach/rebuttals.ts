// Our team's rebuttals (George, 2026-12-17): George (or a manager) pastes a set of rebuttals, Spotter sorts each one under
// the objection it answers, and they show on Ask Spotter > Rebuttals for everyone, credited to whoever they came from.
// The whole set is also kept as one Spotter source (part 'u:rebuttals'), so Ask Spotter quotes them too.
import { OBJECTIONS_LIBRARY } from './objections';

export const REB_KEY = 'dispatch-rebuttals';
export const REB_SOURCE = 'u:rebuttals';

export interface Rebuttal {
  id: string;
  /** a library objection id (src/coach/objections.ts), or 'x:<slug>' for one the library doesn't have */
  obj: string;
  /** the objection's wording, kept for 'x:' ones */
  label?: string;
  say: string;
  from: string;
  at: number;
  by: string;
}
export interface RebStore { items: Rebuttal[]; /** starter-set lines George hid, as '<objection id>:<index>' */ hidden?: string[] }
export const starterKey = (obj: string, i: number) => `${obj}:${i}`;
export function setHidden(store: RebStore, key: string, hide: boolean): RebStore {
  const h = new Set(store.hidden ?? []); if (hide) h.add(key); else h.delete(key);
  return { ...store, hidden: [...h].slice(0, 500) };
}
/** The starter set without the lines George hid. */
export function visibleStarter(store: Pick<RebStore, 'hidden'>, obj: string): { say: string; i: number }[] {
  const o = OBJECTIONS_LIBRARY.find(x => x.id === obj);
  const h = new Set(store.hidden ?? []);
  return (o?.responses ?? []).map((r, i) => ({ say: r.say, i })).filter(r => !h.has(starterKey(obj, r.i)));
}

/** A sorted draft from a pasted set, before George saves it. */
export interface RebDraft { obj: string; label?: string; say: string }

export const slug = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const LIB_IDS = new Set(OBJECTIONS_LIBRARY.map(o => o.id));

export function objLabel(obj: string, label?: string): string {
  return OBJECTIONS_LIBRARY.find(o => o.id === obj)?.label ?? label ?? obj.replace(/^x:/, '').replace(/-/g, ' ');
}

/** Turns a draft into a stored objection key: library id when it is one, else 'x:<slug of its wording>'. */
export function objKey(d: RebDraft): { obj: string; label?: string } {
  if (LIB_IDS.has(d.obj)) return { obj: d.obj };
  const label = (d.label ?? d.obj.replace(/^x:/, '')).trim().slice(0, 120) || 'Other';
  const lib = OBJECTIONS_LIBRARY.find(o => norm(o.label) === norm(label));
  return lib ? { obj: lib.id } : { obj: `x:${slug(label)}`, label };
}

/** Adds drafts to the store, skipping any rebuttal already saved word for word under the same objection. */
export function addRebuttals(store: RebStore, drafts: RebDraft[], from: string, by: string, now: number): { store: RebStore; added: number } {
  const items = [...store.items];
  let added = 0;
  drafts.forEach((d, i) => {
    const say = d.say.trim().slice(0, 4000);
    if (say.length < 8) return;
    const k = objKey(d);
    if (items.some(x => x.obj === k.obj && norm(x.say) === norm(say))) return;
    items.push({ id: `${now.toString(36)}${i.toString(36)}${Math.random().toString(36).slice(2, 5)}`, ...k, say, from: from.trim().slice(0, 80), at: now, by });
    added++;
  });
  return { store: { ...store, items }, added };
}

export const removeRebuttal = (store: RebStore, id: string): RebStore => ({ ...store, items: store.items.filter(x => x.id !== id) });

export function editRebuttal(store: RebStore, id: string, say: string): RebStore {
  return { ...store, items: store.items.map(x => (x.id === id ? { ...x, say: say.trim().slice(0, 4000) } : x)) };
}

/** Objections that have team rebuttals, library order first, then the team's own, each with its rebuttals newest first. */
export function grouped(store: RebStore): { obj: string; label: string; items: Rebuttal[] }[] {
  const by = new Map<string, Rebuttal[]>();
  for (const r of store.items) by.set(r.obj, [...(by.get(r.obj) ?? []), r]);
  const order = [...OBJECTIONS_LIBRARY.map(o => o.id).filter(id => by.has(id)), ...[...by.keys()].filter(k => !LIB_IDS.has(k)).sort()];
  return order.map(obj => { const items = by.get(obj)!.sort((a, b) => b.at - a.at); return { obj, label: objLabel(obj, items.find(x => x.label)?.label), items }; });
}

/** The Spotter source text: every objection with our rebuttals, credited. */
export function rebuttalsText(store: RebStore): string {
  return grouped(store).map(g => `Objection: "${g.label}"\n${g.items.map(r => `- Our rebuttal${r.from ? ` (from ${r.from})` : ''}: ${r.say}`).join('\n')}`).join('\n\n');
}

/** A quick split without Claude, for text already written as "Objection: … / Rebuttal: …" (also the fallback). */
export function quickSplit(text: string): RebDraft[] {
  const out: RebDraft[] = [];
  let cur = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const o = /^(?:objection|obj|they say|client)\s*[:\-–]\s*(.+)$/i.exec(line);
    const r = /^(?:rebuttal|response|say|answer|agent)\s*[:\-–]\s*(.+)$/i.exec(line);
    if (o) { cur = o[1].replace(/^["“]|["”]$/g, '').trim(); continue; }
    if (r && cur) { out.push(matchDraft(cur, r[1])); continue; }
    if (cur && out.length && out[out.length - 1].label === cur) out[out.length - 1].say += `\n${line}`;
  }
  return out;
}

/** Puts a rebuttal under the library objection whose wording it matches, else a new one. */
export function matchDraft(said: string, say: string): RebDraft {
  const n = norm(said);
  const hit = OBJECTIONS_LIBRARY.find(o => norm(o.label) === n || o.sounds.some(s => n.includes(norm(s)) || norm(s).includes(n)));
  return hit ? { obj: hit.id, label: said, say: say.trim() } : { obj: `x:${slug(said)}`, label: said, say: say.trim() };
}

// Quick rebuttals search (George, 2026-12-17): an agent types "wife" or "not looking" and gets the objection at once,
// no AI wait. Words, a few everyday synonyms, and the team's own rebuttal text all count.
const SYN: Record<string, string[]> = {
  wife: ['spouse', 'husband'], husband: ['spouse', 'wife'], spouse: ['wife', 'husband'], partner: ['spouse'], girlfriend: ['spouse'], boyfriend: ['spouse'],
  afford: ['expensive', 'money', 'price'], expensive: ['afford', 'price'], cost: ['price', 'expensive'], broke: ['money', 'afford'], money: ['afford'],
  busy: ['later', 'time'], later: ['busy', 'time'], callback: ['later'], scam: ['trust', 'legit'], legit: ['trust', 'scam'],
  job: ['work'], employer: ['work'], looking: ['interested', 'need'], interested: ['need'], think: ['sleep'], email: ['send', 'info'], mail: ['send', 'info'],
  old: ['age', 'older'], young: ['healthy'], kids: ['family', 'children'], children: ['kids'], bank: ['account', 'pay'], cancel: ['contract'],
};
const STOPQ = new Set('i im a an the to my me it is of for and or not dont do just right now so we you they he she that this at on with be have has need'.split(' '));
const words = (s: string) => norm(s).split(' ').filter(w => w.length > 1);

export interface ObjHit { obj: string; label: string; score: number }

/** The objections that best match what the agent typed, best first. */
export function findObjections(q: string, team: Rebuttal[]): ObjHit[] {
  const raw = words(q);
  if (!raw.length) return [];
  const key = raw.filter(w => !STOPQ.has(w));
  const qs = new Set((key.length ? key : raw).flatMap(w => [w, ...(SYN[w] ?? []), ...(w.endsWith('s') ? [w.slice(0, -1)] : [])]));
  const phrase = norm(q);
  const pool: { obj: string; label: string; text: string }[] = OBJECTIONS_LIBRARY.map(o => ({ obj: o.id, label: o.label, text: [o.label, ...o.sounds, ...o.tags].join(' ') }));
  for (const g of grouped({ items: team })) {
    const extra = g.items.map(r => r.say).join(' ');
    const p = pool.find(x => x.obj === g.obj);
    if (p) p.text += ` ${extra}`; else pool.push({ obj: g.obj, label: g.label, text: `${g.label} ${g.label} ${extra}` });
  }
  return pool.map(p => {
    const t = norm(p.text), lw = new Set(words(p.label)), tw = new Set(t.split(' '));
    let score = 0;
    for (const w of qs) { if (lw.has(w)) score += 3; else if (tw.has(w)) score += 1; else if (w.length > 4 && t.includes(w)) score += 0.5; }
    if (phrase.length > 5 && t.includes(phrase)) score += 4;
    return { obj: p.obj, label: p.label, score };
  }).filter(h => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
}
