'use client';
// Objections (George, 2026-12-12; lives on the Ask Spotter page): during a presentation, one tap on the objection shows why it comes up,
// what our own agents said when it closed, and expert responses to say, each credited to its method.
import { useEffect, useRef, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { METHODS, OBJECTIONS_LIBRARY, type Objection } from '../../src/coach/objections';
import type { TeamObjection } from '../../src/coach/teamRebuttals';
import { findObjections, grouped, objLabel, slug, starterKey, visibleStarter, type RebDraft, type Rebuttal, type RebStore } from '../../src/coach/rebuttals';

async function rebCall<T>(method: 'GET' | 'POST', body?: unknown): Promise<T & { error?: string }> {
  if (!LIVE) return { error: 'Demo: in the live app this is saved for the team.' } as T & { error?: string };
  const { data } = await db().auth.getSession();
  const t = data.session?.access_token;
  if (!t) return { error: 'Your sign-in ran out. Sign out and back in.' } as T & { error?: string };
  const r = await fetch('/api/arc/rebuttals', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { ...j, error: j.error ?? `Not saved (${r.status})` };
}

/** what George taught in Add to Spotter (titles only), so a rebuttal set there can be moved into the Rebuttals list */
async function loadTaught(): Promise<{ id: string; title: string; text: string }[]> {
  if (!LIVE) return [];
  const { data } = await db().auth.getSession();
  const t = data.session?.access_token; if (!t) return [];
  const r = await fetch('/api/arc/teach', { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => ({})) as { items?: { id: string; title: string; text: string; video?: string }[] } : {};
  return (j.items ?? []).filter(x => x.id && x.id !== 'rebuttals' && !x.video);
}

function useRebuttals() {
  const [items, setItems] = useState<Rebuttal[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const take = (r: Partial<RebStore>) => { if (r.items) setItems(r.items); if (r.hidden) setHidden(r.hidden); };
  const load = () => { if (LIVE) void rebCall<Partial<RebStore>>('GET').then(take); };
  useEffect(load, []);
  return { items, setItems, hidden, take, load };
}

/** George's review page (2026-12-17): every objection with every rebuttal, to build the team's base. Starter lines can be
 *  kept as ours (optionally edited), hidden or brought back; ours can be edited or removed; a new one added in place. */
function SeeAll({ reb, onClose }: { reb: ReturnType<typeof useRebuttals>; onClose: () => void }) {
  const [edit, setEdit] = useState<{ key: string; say: string } | null>(null);
  const [showHidden, setShowHidden] = useState(false), [err, setErr] = useState('');
  const [paste, setPaste] = useState<{ fixed?: { obj: string; label: string }; newObjection?: boolean; taught?: { id: string; title: string } } | null>(null);
  const [taught, setTaught] = useState<{ id: string; title: string; text: string }[]>([]), [note, setNote] = useState('');
  useEffect(() => { void loadTaught().then(setTaught); }, []);
  const act = async (body: Record<string, unknown>) => {
    setErr('');
    const r = await rebCall<Partial<RebStore>>('POST', body);
    if (r.error) { setErr(r.error); return false; }
    reb.take(r); setEdit(null); return true;
  };
  const groups = grouped({ items: reb.items });
  const all = [...OBJECTIONS_LIBRARY.map(o => ({ obj: o.id, label: o.label })), ...groups.filter(g => g.obj.startsWith('x:')).map(g => ({ obj: g.obj, label: g.label }))];
  const hid = new Set(reb.hidden);
  const [team, setTeam] = useState<TeamObjection[]>([]);
  useEffect(() => { void loadTeam().then(setTeam); }, []);
  const losing = team.filter(t => (t.lost ?? 0) > 0).sort((a, b) => (b.lost ?? 0) - (a.lost ?? 0));
  const jump = (obj: string) => document.getElementById(`reb-${obj}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  // most common first (George, 2026-12-17: "the objections showing aren't ones we get often"); rare ones fold away
  const lostOf = (obj: string) => team.find(t => t.id === obj)?.lost ?? 0;
  const oursOf = (obj: string) => groups.find(g => g.obj === obj)?.items.length ?? 0;
  const [showRare, setShowRare] = useState(false);
  const ranked = [...all].sort((a, b) => lostOf(b.obj) - lostOf(a.obj) || oursOf(b.obj) - oursOf(a.obj));
  const common = ranked.filter(x => lostOf(x.obj) >= 3 || oursOf(x.obj) > 0 || !team.length), rare = ranked.filter(x => !common.includes(x));
  const ourCount = reb.items.length, starterLeft = OBJECTIONS_LIBRARY.reduce((n, o) => n + visibleStarter({ hidden: reb.hidden }, o.id).length, 0);
  if (paste) return <div className="rebsee"><AddRebuttals {...paste} known={all} onClose={() => setPaste(null)} onSaved={(items, n) => {
    reb.setItems(items); const moved = paste.taught?.id; setPaste(null);
    if (moved && n) setTaught(x => x.filter(t => t.id !== moved));
    setNote(n ? `Saved ${n} rebuttal${n === 1 ? '' : 's'}${moved ? ', and the old copy in Add to Spotter is gone' : ''}.` : 'Those were already saved.');
  }} /></div>;
  return <div className="rebsee">
    <div className="rebhead"><h3>All rebuttals</h3><span className="bar"><button className="btn sm primary" onClick={() => setPaste({ newObjection: true })}>+ New objection</button><button className="btn sm" onClick={onClose}>Done</button></span></div>
    {note && <p className="hint ok">{note}</p>}
    {taught.length > 0 && <div className="reblose">
      <div className="cheye">Taught in Add to Spotter</div>
      <p className="muted small">Rebuttals you pasted into Add to Spotter before this list existed. Move them here so they&rsquo;re split up, filed under an objection, and show in the pop-out.</p>
      {taught.map(t => <div key={t.id} className="rebtaught"><span><b>{t.title}</b> <span className="muted small">{t.text.slice(0, 90)}{t.text.length > 90 ? '…' : ''}</span></span>
        <button className="btn sm" onClick={() => setPaste({ taught: { id: t.id, title: t.title } })}>Move to Rebuttals</button></div>)}
    </div>}
    <p className="muted small">{ourCount} of ours, {starterLeft} from the starter set, {reb.hidden.length} hidden. Spotter and the pop-out only use what&rsquo;s shown here. <b>Keep</b> makes a starter rebuttal the team&rsquo;s own; <b>Hide</b> takes it out.</p>
    {losing.length > 0 && <div className="reblose">
      <div className="cheye">Where we lose: objections on presentations that didn&rsquo;t close</div>
      <p className="muted small">From our recorded presentations, last 12 months. Start at the top: give each one rebuttals you stand behind.</p>
      <table className="rt"><thead><tr><th>Objection</th><th>Lost presentations</th><th>Our rebuttals</th></tr></thead><tbody>
        {losing.map(t => { const n = (groups.find(g => g.obj === t.id)?.items.length ?? 0);
          return <tr key={t.id} onClick={() => jump(t.id)} style={{ cursor: 'pointer' }}><td>{t.label}</td><td><b>{t.lost}</b></td><td>{n ? n : <span className="spill amber">None yet</span>}</td></tr>; })}
      </tbody></table>
    </div>}
    <label className="small"><input type="checkbox" checked={showHidden} onChange={e => setShowHidden(e.target.checked)} /> Show hidden ones</label>
    {err && <p className="hint warn">{err}</p>}
    {[...common, ...(showRare ? rare : [])].map(({ obj, label }) => {
      const mine = groups.find(g => g.obj === obj)?.items ?? [];
      const lib = OBJECTIONS_LIBRARY.find(o => o.id === obj);
      const starter = (lib?.responses ?? []).map((r, i) => ({ say: r.say, i, key: starterKey(obj, i), hidden: hid.has(starterKey(obj, i)) })).filter(r => showHidden || !r.hidden);
      return <section key={obj} id={`reb-${obj}`} className="rebsec">
        <h4>{label} <span className="muted small">{mine.length} ours &middot; {starter.filter(r => !r.hidden).length} starter</span></h4>
        {mine.map(r => edit?.key === r.id
          ? <div key={r.id} className="rebdraft"><textarea className="input" rows={4} value={edit.say} onChange={e => setEdit({ key: r.id, say: e.target.value })} />
            <span className="bar"><button className="btn sm primary" disabled={edit.say.trim().length < 8} onClick={() => void act({ action: 'edit', id: r.id, say: edit.say })}>Save</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></span></div>
          : <blockquote key={r.id} className="objsay ours">&ldquo;{r.say}&rdquo;<cite>Ours{r.from && !/^george\b/i.test(r.from) ? ` · ${r.from}` : ''} &middot; <button className="linkish" onClick={() => setEdit({ key: r.id, say: r.say })}>Edit</button> &middot; <button className="linkish" onClick={() => { if (window.confirm('Remove this rebuttal?')) void act({ action: 'remove', id: r.id }); }}>Remove</button></cite></blockquote>)}
        {starter.map(r => edit?.key === r.key
          ? <div key={r.key} className="rebdraft"><textarea className="input" rows={4} value={edit.say} onChange={e => setEdit({ key: r.key, say: e.target.value })} />
            <span className="bar"><button className="btn sm primary" disabled={edit.say.trim().length < 8} onClick={() => void act({ action: 'save', drafts: [{ obj, say: edit.say }], from: '', hide: r.key })}>Keep as ours</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></span></div>
          : <blockquote key={r.key} className={`objsay${r.hidden ? ' rebhidden' : ''}`}>&ldquo;{r.say}&rdquo;<cite>{r.hidden ? 'Hidden' : 'Starter'} &middot; {r.hidden
            ? <button className="linkish" onClick={() => void act({ action: 'unhide', id: r.key })}>Show again</button>
            : <><button className="linkish" onClick={() => void act({ action: 'save', drafts: [{ obj, say: r.say }], from: '', hide: r.key })}>Keep</button> &middot; <button className="linkish" onClick={() => setEdit({ key: r.key, say: r.say })}>Edit</button> &middot; <button className="linkish" onClick={() => void act({ action: 'hide', id: r.key })}>Hide</button></>}</cite></blockquote>)}
        <button className="linkish small" onClick={() => setPaste({ fixed: { obj, label } })}>+ Add rebuttals (one or a bunch)</button>
      </section>; })}
    {rare.length > 0 && <button className="btn sm" onClick={() => setShowRare(v => !v)}>{showRare ? 'Hide the less common ones' : `Less common (${rare.length})`}</button>}
  </div>;
}

/** George pastes a set of rebuttals; Spotter sorts them under objections; he checks and saves. */
/** Pasting rebuttals (George, 2026-12-17): a mixed set is sorted under objections; for one objection (picked, or a new one
 *  George names) a bunch pasted at once is split into separate rebuttals. Also moves something taught in Add to Spotter. */
function AddRebuttals({ onSaved, onClose, fixed, newObjection, taught, known = [] }: { onSaved: (items: Rebuttal[], added: number) => void; onClose: () => void;
  fixed?: { obj: string; label: string }; newObjection?: boolean; taught?: { id: string; title: string }; known?: { obj: string; label: string }[] }) {
  const [text, setText] = useState(''), [from, setFrom] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [name, setName] = useState(''), [moveTo, setMoveTo] = useState<string>(fixed?.obj ?? 'new');
  const [drafts, setDrafts] = useState<RebDraft[] | null>(null);
  const target = (): { obj: string; label?: string } | null => {
    if (fixed) return fixed;
    if (newObjection || (taught && moveTo === 'new')) return name.trim() ? { obj: `x:${slug(name)}`, label: name.trim() } : null;
    if (taught) { const k = known.find(x => x.obj === moveTo); return k ? { obj: k.obj, label: k.label } : null; }
    return null;
  };
  const sort = async () => {
    const t = target();
    setBusy(t ? 'Splitting them into separate rebuttals…' : 'Sorting them under the objections…'); setErr('');
    const r = await rebCall<{ drafts?: RebDraft[] }>('POST', { action: taught ? 'import' : 'split', text, ...(taught ? { taught: taught.id } : {}), ...(t ?? {}) });
    setBusy('');
    if (r.error) return setErr(r.error);
    if (!r.drafts?.length) return setErr('No rebuttals found in that text.');
    setDrafts(r.drafts);
  };
  const save = async () => {
    setBusy('Saving…'); setErr('');
    const r = await rebCall<{ items?: Rebuttal[]; added?: number }>('POST', { action: 'save', drafts, from, ...(taught ? { taught: taught.id } : {}) });
    setBusy('');
    if (r.error) return setErr(r.error);
    onSaved(r.items ?? [], r.added ?? 0);
  };
  const set = (i: number, d: Partial<RebDraft>) => setDrafts(x => x!.map((y, j) => (j === i ? { ...y, ...d } : y)));
  const customs = [...new Map([...known.filter(k => k.obj.startsWith('x:')).map(k => [k.obj, k.label] as const),
    ...(drafts ?? []).filter(d => d.obj.startsWith('x:')).map(d => [d.obj, d.label ?? objLabel(d.obj)] as const)]).entries()];
  const one = !!(fixed || newObjection || taught);
  const title = fixed ? `Add rebuttals: ${fixed.label}` : newObjection ? 'New objection' : taught ? `Move to Rebuttals: ${taught.title}` : 'Add a set of rebuttals';
  const ready = taught ? !!target() : newObjection ? !!name.trim() && text.trim().length >= 8 : text.trim().length >= (one ? 8 : 20);
  return <div className="rebadd">
    {!drafts ? <>
      <h3>{title}</h3>
      {newObjection && <input className="input" autoFocus placeholder="What the client says, e.g. Not looking for insurance" value={name} onChange={e => setName(e.target.value)} />}
      {taught && <>
        <p className="muted small">Dispatch splits what you taught Spotter into separate rebuttals under one objection. You check them, and once saved the old copy in Add to Spotter is removed so Spotter doesn&rsquo;t read it twice.</p>
        <select value={moveTo} onChange={e => setMoveTo(e.target.value)} aria-label="Objection">
          <option value="new">A new objection…</option>
          {known.map(k => <option key={k.obj} value={k.obj}>{k.label}</option>)}
        </select>
        {moveTo === 'new' && <input className="input" placeholder="Name it, e.g. I'm not looking for insurance right now" value={name} onChange={e => setName(e.target.value)} />}
      </>}
      {!taught && <>
        <p className="muted small">{one ? 'Paste one rebuttal or a whole bunch at once. Dispatch splits them into separate rebuttals, word for word, and you check before saving.'
          : <>Paste them in any form: a script, notes, or &ldquo;Objection: &hellip; / Rebuttal: &hellip;&rdquo;. Spotter puts each one under the objection it answers, word for word, and you check before saving.</>}</p>
        <input className="input" placeholder="From (credited, optional), e.g. Marshall" value={from} onChange={e => setFrom(e.target.value)} />
        <textarea className="input" rows={10} placeholder="Paste the rebuttals" value={text} onChange={e => setText(e.target.value)} />
      </>}
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!busy || !ready} onClick={() => void sort()}>{one ? 'Split them' : 'Sort them'}</button><span className="muted small">{busy}</span></div>
    </> : <>
      <h3>Check {drafts.length} rebuttal{drafts.length === 1 ? '' : 's'}</h3>
      <p className="muted small">Fix the words, change the objection if one is in the wrong place, or remove any you don&rsquo;t want.</p>
      {drafts.map((d, i) => <div key={i} className="rebdraft">
        <select value={d.obj} aria-label="Objection" onChange={e => set(i, { obj: e.target.value, label: customs.find(([k]) => k === e.target.value)?.[1] })}>
          {OBJECTIONS_LIBRARY.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          {customs.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <textarea className="input" rows={3} value={d.say} aria-label="Rebuttal" onChange={e => set(i, { say: e.target.value })} />
        <button className="linkish" onClick={() => setDrafts(x => x!.filter((_, j) => j !== i))}>Remove</button>
      </div>)}
      <div className="bar"><button className="btn" onClick={() => setDrafts(null)}>Back</button><button className="btn primary" disabled={!!busy || !drafts.length} onClick={() => void save()}>Save {drafts.length}{from ? ` from ${from}` : ''}</button><span className="muted small">{busy}</span></div>
    </>}
    {err && <p className="hint warn">{err}</p>}
  </div>;
}

function OurRebuttals({ items, admin, onChange }: { items: Rebuttal[]; admin: boolean; onChange: (items: Rebuttal[]) => void }) {
  const [edit, setEdit] = useState<{ id: string; say: string } | null>(null);
  if (!items.length) return null;
  const act = async (body: unknown) => { const r = await rebCall<{ items?: Rebuttal[] }>('POST', body); if (!r.error && r.items) onChange(r.items); setEdit(null); };
  return <>
    <div className="cheye c-blue">Our team&rsquo;s rebuttals</div>
    {items.map(r => edit?.id === r.id
      ? <div key={r.id} className="rebdraft"><textarea className="input" rows={4} value={edit.say} onChange={e => setEdit({ id: r.id, say: e.target.value })} />
        <span className="bar"><button className="btn sm primary" disabled={edit.say.trim().length < 8} onClick={() => void act({ action: 'edit', id: r.id, say: edit.say })}>Save</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></span></div>
      : <blockquote key={r.id} className="objsay ours">&ldquo;{r.say}&rdquo;<cite>{!r.from || /^george\b/i.test(r.from) ? 'Dispatch / our team' : r.from}{admin && <> &middot; <button className="linkish" onClick={() => setEdit({ id: r.id, say: r.say })}>Edit</button> &middot; <button className="linkish" onClick={() => { if (window.confirm('Remove this rebuttal?')) void act({ action: 'remove', id: r.id }); }}>Remove</button></>}</cite></blockquote>)}
  </>;
}

let teamCache: { at: number; v: TeamObjection[] } | null = null;
async function loadTeam(): Promise<TeamObjection[]> {
  if (!LIVE) return [];
  if (teamCache && Date.now() - teamCache.at < 600_000) return teamCache.v;
  const { data } = await db().auth.getSession();
  const t = data.session?.access_token;
  if (!t) return [];
  const r = await fetch('/api/coach/objections', { headers: { Authorization: `Bearer ${t}` } }).then(x => x.json()).catch(() => ({}));
  teamCache = { at: Date.now(), v: (r as { team?: TeamObjection[] }).team ?? [] };
  return teamCache.v;
}

/** Ask Spotter > Objections: tap what the client said; see why, what closed for our team, and what to say. */
export function ObjectionsPick({ onAsk, admin = false, focusKey = 0 }: { onAsk?: (q: string) => void; admin?: boolean; /** changes when the pop-out opens: focus the search */ focusKey?: number }) {
  const [pick, setPick] = useState<Objection | null>(null);
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusKey) { setPick(null); setTimeout(() => box.current?.focus(), 250); } }, [focusKey]);
  const reb = useRebuttals();
  const [adding, setAdding] = useState(false), [note, setNote] = useState(''), [seeAll, setSeeAll] = useState(false);
  const starterOf = (o: Objection) => { const v = new Set(visibleStarter({ hidden: reb.hidden }, o.id).map(x => x.i)); return o.responses.filter((_, i) => v.has(i)); };
  const groups = grouped({ items: reb.items });
  const ours = (id: string) => groups.find(g => g.obj === id)?.items ?? [];
  const extra = groups.filter(g => g.obj.startsWith('x:'));
  const [team, setTeam] = useState<TeamObjection[]>([]);
  useEffect(() => { void loadTeam().then(setTeam); }, []);
  useEffect(() => {
    if (!pick) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPick(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [pick]);
  const t = pick ? team.find(x => x.id === pick.id) : undefined;
  const asObj = (obj: string, label: string): Objection => OBJECTIONS_LIBRARY.find(o => o.id === obj) ?? { id: obj, label, sounds: [label], tags: [], why: '', listen: '', responses: [], avoid: '' };
  const hits = q.trim() ? findObjections(q, reb.items) : [];
  // most common on our presentations first; the rest under "Less common" (George, 2026-12-17)
  const heardOf = (id: string) => { const x = team.find(y => y.id === id); return (x?.lost ?? 0) + (x?.heard ?? 0); };
  const byUse = [...OBJECTIONS_LIBRARY].sort((a, b) => heardOf(b.id) - heardOf(a.id) || ours(b.id).length - ours(a.id).length);
  const common = byUse.filter(o => heardOf(o.id) >= 3 || ours(o.id).length > 0 || !team.length), rare = byUse.filter(o => !common.includes(o));
  if (seeAll) return <div className="objinline"><SeeAll reb={reb} onClose={() => setSeeAll(false)} /></div>;
  if (adding) return <div className="objinline"><AddRebuttals onClose={() => setAdding(false)} onSaved={(items, n) => { reb.setItems(items); setAdding(false); setNote(n ? `Saved ${n} rebuttal${n === 1 ? '' : 's'}. Spotter uses them from now on.` : 'Those were already saved.'); }} /></div>;
  return <div className="objinline">
    {!pick ? <>
      <div className="rebhead"><h3>What did they say?</h3>{admin && <span className="bar"><button className="btn sm" onClick={() => setSeeAll(true)}>See all</button><button className="btn sm" onClick={() => { setNote(''); setAdding(true); }}>+ Add a set of rebuttals</button></span>}</div>
      <input ref={box} className="input rebsearch" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder='Type it: "talk to wife", "not looking", "too expensive"' aria-label="Search rebuttals"
        onKeyDown={e => { if (e.key === 'Enter' && hits[0]) setPick(asObj(hits[0].obj, hits[0].label)); }} />
      {note && <p className="hint">{note}</p>}
      {q.trim() ? <div className="rebhits">
        {!hits.length && <p className="muted small">No rebuttal for that yet.{onAsk && <> <button className="linkish" onClick={() => onAsk(`The client said "${q.trim()}". What do I say?`)}>Ask Spotter</button></>}</p>}
        {hits.map((h, i) => { const o = asObj(h.obj, h.label), mine = ours(h.obj);
          const lines = [...mine.map(r => ({ say: r.say, by: !r.from || /^george\b/i.test(r.from) ? 'Our team' : r.from, ours: true })), ...starterOf(o).map(r => ({ say: r.say, by: 'Starter', ours: false }))].slice(0, i === 0 ? 3 : 1);
          return <div key={h.obj} className="rebhit">
            <button className="rebhitname" onClick={() => setPick(o)}>{o.label} <span className="muted small">all &rsaquo;</span></button>
            {lines.map((l, k) => <blockquote key={k} className={`objsay${l.ours ? ' ours' : ''}`}>&ldquo;{l.say}&rdquo;<cite>{l.by}</cite></blockquote>)}
          </div>; })}
      </div> : <>
      <p className="muted small">Or tap the objection you just heard. Our team&rsquo;s own rebuttals show first, then the starter set.</p>
      <div className="objchips">{common.map(o => <button key={o.id} className="chip" onClick={() => setPick(o)}>{o.label}{ours(o.id).length ? <span className="rebn">{ours(o.id).length}</span> : null}</button>)}</div>
      {rare.length > 0 && <details className="rebrare"><summary className="muted small">Less common ({rare.length})</summary>
        <div className="objchips">{rare.map(o => <button key={o.id} className="chip" onClick={() => setPick(o)}>{o.label}{ours(o.id).length ? <span className="rebn">{ours(o.id).length}</span> : null}</button>)}</div></details>}
      {extra.length > 0 && <><div className="cheye" style={{ marginTop: 14 }}>More from our team</div>
        <div className="objchips">{extra.map(g => <button key={g.obj} className="chip" onClick={() => setPick({ id: g.obj, label: g.label, sounds: [g.label], tags: [], why: '', listen: '', responses: [], avoid: '' })}>{g.label}<span className="rebn">{g.items.length}</span></button>)}</div></>}
      </>}
    </> : <div className="objbody">
      <button className="linkish" onClick={() => setPick(null)}>&larr; All objections</button>
      <h3>{pick.label}</h3>
      {pick.why && <p className="muted small">{pick.why}</p>}
      {pick.listen && <p className="small"><b>Listen for:</b> {pick.listen}</p>}
      <OurRebuttals items={ours(pick.id)} admin={admin} onChange={reb.setItems} />
      {!!t?.best.length && <>
        <div className="cheye c-green">What closed for our team</div>
        {t.best.slice(0, 3).map((b, i) => <blockquote key={i} className="objsay">&ldquo;{b.said}&rdquo;<cite>{b.agent}{b.sold ? ', sold' : ', turned it around'}</cite></blockquote>)}
      </>}
      {starterOf(pick).length > 0 && <div className="cheye">Starter set</div>}
      {starterOf(pick).map((r, i) => <blockquote key={i} className="objsay">&ldquo;{r.say}&rdquo;
        <cite>{METHODS[r.method].name} &middot; {METHODS[r.method].who}</cite>{r.note && <small className="muted">{r.note}</small>}</blockquote>)}
      {pick.avoid && <p className="small"><b>Avoid:</b> {pick.avoid}</p>}
      {onAsk && <button className="btn" onClick={() => onAsk(`The client said "${pick.sounds[0]}". What's the best way to handle it on an AIL presentation?`)}>Ask Spotter about this</button>}
    </div>}
  </div>;
}

/** Coaching > Library: every objection, open one to see the responses (same content as the button). */
export function ObjectionLibrary() {
  const [team, setTeam] = useState<TeamObjection[]>([]);
  useEffect(() => { void loadTeam().then(setTeam); }, []);
  return <section className="objlib">
    <h3>Objections on the presentation</h3>
    <p className="muted small">The most common objections, why they come up, and what to say: proven methods from sales experts and, once our presentations show it, what closed for our own team. The same list is on the Objections tab in Ask Spotter.</p>
    {OBJECTIONS_LIBRARY.map(o => { const t = team.find(x => x.id === o.id);
      return <details key={o.id} className="objitem"><summary><b>{o.label}</b>{t?.heard ? <span className="muted small"> &middot; heard {t.heard}&times; on our presentations</span> : null}</summary>
        <p className="muted small">{o.why}</p><p className="small"><b>Listen for:</b> {o.listen}</p>
        {t?.best.slice(0, 3).map((b, i) => <blockquote key={`t${i}`} className="objsay">&ldquo;{b.said}&rdquo;<cite>{b.agent}{b.sold ? ', sold' : ', turned it around'}</cite></blockquote>)}
        {o.responses.map((r, i) => <blockquote key={i} className="objsay">&ldquo;{r.say}&rdquo;<cite>{METHODS[r.method].name} &middot; {METHODS[r.method].who}, {METHODS[r.method].from}</cite>{r.note && <small className="muted">{r.note}</small>}</blockquote>)}
        <p className="small"><b>Avoid:</b> {o.avoid}</p>
      </details>; })}
  </section>;
}
