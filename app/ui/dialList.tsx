'use client';
// Custom dialing lists and saved filters (George, 2026-12-10).
import { useEffect, useMemo, useState } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { PICKS, buildList, recipeName, type Group, type PickKind, type Recipe } from '../../src/contacts/dialList';
import { Dialog } from './shared';

type D = ReturnType<typeof useDialer>;
const RKEY = 'dispatch-dial-recipes';
const read = <T,>(k: string, dflt: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : dflt; } catch { return dflt; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } };

const blank = (): Group => ({ pick: 'callback', states: [], minDials: null, maxDials: null, take: null });
const num = (s: string) => (s.trim() === '' || isNaN(+s) ? null : Math.max(0, Math.round(+s)));

/** Build a list from groups in order ("TX callbacks 3+, 20 FL no-shows, 30 fresh TN"), then Today dials it. */
export function DialListBuilder({ d, lost, goodNow, onClose, onStarted }: { d: D; lost: Set<string>; goodNow: (c: Contact) => boolean; onClose: () => void; onStarted: (firstId: string) => void }) {
  const [groups, setGroups] = useState<Group[]>([blank()]);
  const [bestFirst, setBestFirst] = useState(true);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<Recipe[]>(() => read<Recipe[]>(RKEY, []));
  const states = useMemo(() => [...new Set(d.contacts.map(c => (c.state || '').toUpperCase()).filter(s => /^[A-Z]{2}$/.test(s)))].sort(), [d.contacts]);
  const recipe: Recipe = { name: name.trim() || recipeName({ name: '', groups }), groups, bestFirst };
  const built = useMemo(() => buildList(recipe, d.contacts, { now: d.now, lost, goodNow }), [groups, bestFirst, d.contacts, d.now, lost, goodNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, g: Partial<Group>) => setGroups(gs => gs.map((x, j) => (j === i ? { ...x, ...g } : x)));
  const save = () => { const next = [...saved.filter(r => r.name !== recipe.name), recipe]; setSaved(next); write(RKEY, next); d.say(`Saved "${recipe.name}".`); };
  const drop = (n: string) => { const next = saved.filter(r => r.name !== n); setSaved(next); write(RKEY, next); };
  const load = (r: Recipe) => { setGroups(r.groups.map(g => ({ ...g }))); setBestFirst(!!r.bestFirst); setName(r.name); };
  const start = () => { if (!built.ids.length) return; d.startList(recipe.name, built.ids); onClose(); onStarted(built.ids[0]); };
  return (
    <Dialog title="Build a dialing list" onClose={onClose} wide>
      <p className="hint">Add groups in the order you want to call them. Today dials this list until you end it. Contacts with no number, paused, booked, sold or do not call are left out.</p>
      {saved.length > 0 && <div className="dlsaved"><span className="muted">Saved:</span>{saved.map(r =>
        <span key={r.name} className="chip"><button className="linkish" onClick={() => load(r)}>{r.name}</button><button className="bkx" aria-label={`Delete ${r.name}`} onClick={() => drop(r.name)}>✕</button></span>)}</div>}
      <div className="dlgroups">
        {groups.map((g, i) => <div className="dlg" key={i}>
          <span className="dln">{i + 1}</span>
          <label>Who<select value={g.pick} onChange={e => set(i, { pick: e.target.value as PickKind })}>{PICKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>States<StatesInput value={g.states} known={states} onChange={v => set(i, { states: v })} /></label>
          <label>Dials<span className="dlrange"><input inputMode="numeric" placeholder="min" value={g.minDials ?? ''} onChange={e => set(i, { minDials: num(e.target.value) })} />
            <input inputMode="numeric" placeholder="max" value={g.maxDials ?? ''} onChange={e => set(i, { maxDials: num(e.target.value) })} /></span></label>
          <label>How many<input inputMode="numeric" placeholder="All" value={g.take ?? ''} onChange={e => set(i, { take: num(e.target.value) })} /></label>
          <span className="dlcount"><b>{built.per[i]?.took ?? 0}</b> of {built.per[i]?.match ?? 0}</span>
          {groups.length > 1 && <button className="bkx" aria-label="Remove this group" onClick={() => setGroups(gs => gs.filter((_, j) => j !== i))}>✕</button>}
        </div>)}
      </div>
      <div className="row2"><button className="btn" onClick={() => setGroups(gs => [...gs, blank()])}>+ Add a group</button>
        <label className="chk"><input type="checkbox" checked={bestFirst} onChange={e => setBestFirst(e.target.checked)} /> In each group, people at a good time to call right now go first</label></div>
      <label className="dlname">Name<input placeholder={recipeName({ name: '', groups })} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="row2 dlfoot">
        <b>{built.ids.length} contacts</b>
        <span className="tbtns"><button className="btn" onClick={save}>Save this list</button>
          <button className="btn" disabled={!built.ids.length} onClick={() => { for (const id of built.ids) d.pin(id); onClose(); }}>Add to Today instead</button>
          <button className="btn primary" disabled={!built.ids.length} onClick={start}>Start dialing</button></span>
      </div>
    </Dialog>
  );
}

/** States typed as "TX, FL"; kept as typed until the box loses focus, with the known states suggested. */
function StatesInput({ value, known, onChange }: { value: string[]; known: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState(value.join(', '));
  const parse = (x: string) => x.toUpperCase().split(/[^A-Z]+/).filter(s => s.length === 2);
  const bad = parse(t).filter(s => !known.includes(s));
  return <><input placeholder="Any, or TX, FL" value={t} onChange={e => { setT(e.target.value); onChange(parse(e.target.value)); }} title={`Your contacts are in: ${known.join(', ')}`} />
    {bad.length > 0 && <small className="warn">None in {bad.join(', ')}</small>}</>;
}

// ---- Saved filters on the Contacts tab ----
export interface SavedFilter { name: string; view: string; list: string; q: string; state: string; deck: string }
const FKEY = 'dispatch-saved-filters';
export function useSavedFilters() {
  const [all, setAll] = useState<SavedFilter[]>([]);
  useEffect(() => setAll(read<SavedFilter[]>(FKEY, [])), []);
  const put = (f: SavedFilter) => { const n = [...all.filter(x => x.name !== f.name), f]; setAll(n); write(FKEY, n); };
  const del = (name: string) => { const n = all.filter(x => x.name !== name); setAll(n); write(FKEY, n); };
  return { all, put, del };
}
