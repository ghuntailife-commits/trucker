'use client';
// Custom dialing lists and saved filters (George, 2026-12-10).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { BUILT_IN, LIST_ZONES, PICKS, bestTime, buildList, goodNow as goodAt, lastReached, pickupByLocalHour, recipeName, type Group, type PickKind, type Recipe } from '../../src/contacts/dialList';
import { lostDeals } from './contactsNext';
import { Dialog } from './shared';

type D = ReturnType<typeof useDialer>;
const RKEY = 'dispatch-dial-recipes';
const read = <T,>(k: string, dflt: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : dflt; } catch { return dflt; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } };

const blank = (): Group => ({ pick: 'callback', states: [], minDials: null, maxDials: null, take: null });
const num = (s: string) => (s.trim() === '' || isNaN(+s) ? null : Math.max(0, Math.round(+s)));

/** Build a list from groups in order ("TX callbacks 3+, 20 FL no-shows, 30 fresh TN"), then Today dials it. */
export function DialListBuilder({ d, lost, goodNow, onClose, onStarted, start: from }: { d: D; lost: Set<string>; goodNow: (c: Contact) => boolean; onClose: () => void; onStarted: (firstId: string) => void; /** open with this list loaded, to change it */ start?: Recipe }) {
  const [groups, setGroups] = useState<Group[]>(() => from ? from.groups.map(g => ({ ...g })) : [blank()]);
  const [bestFirst, setBestFirst] = useState(from ? !!from.bestFirst : true);
  const [name, setName] = useState(from && !from.builtIn ? from.name : '');
  useOldRecipes(d);
  const saved = d.lists;
  const states = useMemo(() => [...new Set(d.contacts.map(c => (c.state || '').toUpperCase()).filter(s => /^[A-Z]{2}$/.test(s)))].sort(), [d.contacts]);
  const recipe: Recipe = { name: name.trim() || recipeName({ name: '', groups }), groups, bestFirst };
  const built = useMemo(() => buildList(recipe, d.contacts, { now: d.now, lost, goodNow }), [groups, bestFirst, d.contacts, d.now, lost, goodNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, g: Partial<Group>) => setGroups(gs => gs.map((x, j) => (j === i ? { ...x, ...g } : x)));
  const save = () => { d.saveList(recipe); d.say(`Saved "${recipe.name}". Pick it any time from Dialing on Today.`); };
  const drop = (n: string) => d.deleteList(n);
  const load = (r: Recipe) => { setGroups(r.groups.map(g => ({ ...g }))); setBestFirst(!!r.bestFirst); setName(r.name); };
  const start = () => { if (!built.ids.length) return; d.startList(recipe.name, built.ids); onClose(); onStarted(built.ids[0]); };
  return (
    <Dialog title="Build a dialing list" onClose={onClose} wide>
      <p className="hint">Add groups in the order you want to call them. Save it and it shows under Dialing on Today, always up to date. Contacts with no number, paused, booked, sold or do not call are left out.</p>
      {saved.length > 0 && <div className="dlsaved"><span className="muted">Saved:</span>{saved.map(r =>
        <span key={r.name} className="chip"><button className="linkish" onClick={() => load(r)}>{r.name}</button><button className="bkx" aria-label={`Delete ${r.name}`} onClick={() => drop(r.name)}>✕</button></span>)}</div>}
      <div className="dlgroups">
        {groups.map((g, i) => <div className="dlg" key={i}>
          <span className="dln">{i + 1}</span>
          <label>Who<select value={g.pick} onChange={e => set(i, { pick: e.target.value as PickKind })}>{PICKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>States<StatesInput value={g.states} known={states} onChange={v => set(i, { states: v })} /></label>
          <label>Time zone<select value={g.zone ?? ''} onChange={e => set(i, { zone: e.target.value })}><option value="">Any</option>{LIST_ZONES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Dials<span className="dlrange"><input inputMode="numeric" placeholder="min" value={g.minDials ?? ''} onChange={e => set(i, { minDials: num(e.target.value) })} />
            <input inputMode="numeric" placeholder="max" value={g.maxDials ?? ''} onChange={e => set(i, { maxDials: num(e.target.value) })} /></span></label>
          <label>Age<span className="dlrange"><input inputMode="numeric" placeholder="from" value={g.ageMin ?? ''} onChange={e => set(i, { ageMin: num(e.target.value) })} />
            <input inputMode="numeric" placeholder="to" value={g.ageMax ?? ''} onChange={e => set(i, { ageMax: num(e.target.value) })} /></span></label>
          <label>Company or job<input className="dlwords" placeholder="Any, or UPS, FedEx" value={g.words ?? ''} onChange={e => set(i, { words: e.target.value })} /></label>
          <label>From<select value={g.deck ?? ''} onChange={e => set(i, { deck: e.target.value as Group['deck'] })}><option value="">Any list</option><option value="truckers">Truckers</option><option value="hardcards">Hardcards</option></select></label>
          <label>How many<input className="dltake" inputMode="numeric" placeholder="All" value={g.take ?? ''} onChange={e => set(i, { take: num(e.target.value) })} /></label>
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

/** Lists saved in this browser before they moved to the agent's account (2026-12-17) come along once. */
function useOldRecipes(d: D) {
  useEffect(() => {
    const old = read<Recipe[]>(RKEY, []);
    if (!old.length || !d.ready) return;
    for (const r of old) if (!d.lists.some(x => x.name === r.name)) d.saveList(r);
    write(RKEY, []);
  }, [d.ready]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** "Dialing: My Today ▾" on Today (George, 2026-12-17): switch between My Today, Dispatch's lists and your own. */
export function ListPicker({ d, lost, goodNow, onPick, onBuild }: { d: D; lost: Set<string>; goodNow: (c: Contact) => boolean;
  /** before Today changes lists: stop auto-dial, clear Start here */ onPick: () => void; onBuild: (start?: Recipe) => void }) {
  const [open, setOpen] = useState(false);
  const ctx = useMemo(() => ({ now: d.now, lost, goodNow }), [d.now, lost, goodNow]);
  const count = (r: Recipe) => buildList(r, d.contacts, ctx).ids.length;
  const built = useMemo(() => (open ? BUILT_IN.map(r => ({ r, n: count(r) })).filter(x => x.n > 0) : []), [open, d.contacts, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = useMemo(() => (open ? d.lists.map(r => ({ r, n: count(r) })) : []), [open, d.lists, d.contacts, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = d.dialList && !d.dialList.off ? d.dialList.name : null;
  const pick = (r: Recipe) => {
    const ids = buildList(r, d.contacts, ctx).ids;
    if (!ids.length) { d.say(`Nobody in "${r.name}" right now.`); return; }
    onPick(); d.startList(r.name, ids); setOpen(false);
  };
  const today = () => { setOpen(false); if (!on) return; onPick(); d.switchList(false); };
  return <span className="lpick">
    <button className={`btn${on ? ' on' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} title="Which list you're dialing">
      Dialing: <b>{on ?? 'My Today'}</b>{on ? ` · ${d.listLeft} left` : ''} ▾</button>
    {open && <><div className="lpickbg" onClick={() => setOpen(false)} />
      <div className="lpickm" role="menu">
        <button role="menuitemradio" aria-checked={!on} className={!on ? 'cur' : ''} onClick={today}><span>My Today</span><small>Dispatch&rsquo;s daily list</small></button>
        {d.dialList && on == null && <button role="menuitemradio" aria-checked={false} onClick={() => { setOpen(false); onPick(); d.switchList(true); }}><span>Back to {d.dialList.name}</span><small>{d.listLeft} left</small></button>}
        {mine.length > 0 && <div className="lpickh">My lists</div>}
        {mine.map(({ r, n }) => <div key={r.name} className={`lpickrow${on === r.name ? ' cur' : ''}`}>
          <button role="menuitemradio" aria-checked={on === r.name} disabled={!n} onClick={() => pick(r)}><span>{r.name}</span><small>{n}</small></button>
          <button className="linkish" onClick={() => { setOpen(false); onBuild(r); }}>Edit</button></div>)}
        {built.length > 0 && <div className="lpickh">Dispatch lists</div>}
        {built.map(({ r, n }) => <button key={r.name} role="menuitemradio" aria-checked={on === r.name} className={on === r.name ? 'cur' : ''} onClick={() => pick(r)}><span>{r.name}</span><small>{n}</small></button>)}
        <button className="lpicknew" onClick={() => { setOpen(false); onBuild(); }}>+ Make a list (age, company, state, dials…)</button>
      </div></>}
  </span>;
}

/** What a list needs to know besides the contacts: who is a lost deal, and who is at a good hour to call right now. */
export function useListCtx(d: D) {
  const lost = useMemo(() => new Set(lostDeals(d).keys()), [d.contacts, d.noSales, d.sales, d.now]); // eslint-disable-line react-hooks/exhaustive-deps
  const rates = useMemo(() => pickupByLocalHour(d.log, id => d.byId.get(id)?.zone), [d.log, d.byId]);
  const reached = useMemo(() => lastReached(d.log), [d.log]);
  const goodNow = useCallback((c: Contact) => goodAt(c, bestTime(c, reached.get(c.id), rates), d.now), [reached, rates, d.now]);
  return { lost, goodNow };
}
