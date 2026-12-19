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
  const lists = useMemo(() => [...new Set(d.contacts.map(c => c.list).filter(Boolean))].sort(), [d.contacts]);
  const quals = useMemo(() => [...new Set(d.contacts.flatMap(c => c.quals ?? []))].sort(), [d.contacts]);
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
        {groups.map((g, i) => <GroupRow key={i} n={i + 1} g={g} states={states} lists={lists} quals={quals} count={built.per[i]} set={x => set(i, x)}
          onRemove={groups.length > 1 ? () => setGroups(gs => gs.filter((_, j) => j !== i)) : undefined} />)}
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

/** The extra qualifiers a group can add, each shown only once it's added or has a value (George, 2026-12-17). */
const FILTERS: { key: string; label: string; has: (g: Group) => boolean; clear: Partial<Group> }[] = [
  { key: 'dials', label: 'Dials', has: g => g.minDials != null || g.maxDials != null, clear: { minDials: null, maxDials: null } },
  { key: 'last', label: 'Last called (days ago)', has: g => g.lastMin != null || g.lastMax != null, clear: { lastMin: null, lastMax: null } },
  { key: 'age', label: 'Age', has: g => g.ageMin != null || g.ageMax != null, clear: { ageMin: null, ageMax: null } },
  { key: 'words', label: 'Company or job has', has: g => !!g.words?.trim(), clear: { words: '' } },
  { key: 'notWords', label: 'Company or job doesn’t have', has: g => !!g.notWords?.trim(), clear: { notWords: '' } },
  { key: 'noteWords', label: 'Notes have', has: g => !!g.noteWords?.trim(), clear: { noteWords: '' } },
  { key: 'cities', label: 'City', has: g => !!g.cities?.trim(), clear: { cities: '' } },
  { key: 'areaCodes', label: 'Area codes', has: g => !!g.areaCodes?.trim(), clear: { areaCodes: '' } },
  { key: 'lists', label: 'Their list', has: g => !!g.lists?.length, clear: { lists: [] } },
  { key: 'quals', label: 'Qualifiers', has: g => !!g.quals?.length, clear: { quals: [] } },
  { key: 'deck', label: 'Truckers or Hardcards', has: g => !!g.deck, clear: { deck: '' } },
];

function GroupRow({ n, g, states, lists, quals, count, set, onRemove }: { n: number; g: Group; states: string[]; lists: string[]; quals: string[];
  count?: { match: number; took: number }; set: (g: Partial<Group>) => void; onRemove?: () => void }) {
  const [extra, setExtra] = useState<string[]>([]);
  const shown = FILTERS.filter(f => f.has(g) || extra.includes(f.key));
  const hide = (k: string) => { const f = FILTERS.find(x => x.key === k)!; set(f.clear); setExtra(x => x.filter(y => y !== k)); };
  const x = (k: string) => <button className="bkx" aria-label="Remove this filter" onClick={() => hide(k)}>✕</button>;
  const picks = g.picks?.length ? g.picks : [g.pick];
  const zones = g.zones?.length ? g.zones : g.zone ? [g.zone] : [];
  const field = (k: string) => {
    switch (k) {
      case 'dials': return <label key={k}>Dials<span className="dlrange"><input inputMode="numeric" placeholder="min" value={g.minDials ?? ''} onChange={e => set({ minDials: num(e.target.value) })} />
        <input inputMode="numeric" placeholder="max" value={g.maxDials ?? ''} onChange={e => set({ maxDials: num(e.target.value) })} />{x(k)}</span></label>;
      case 'last': return <label key={k}>Last called, days ago<span className="dlrange"><input inputMode="numeric" placeholder="at least" value={g.lastMin ?? ''} onChange={e => set({ lastMin: num(e.target.value) })} />
        <input inputMode="numeric" placeholder="at most" value={g.lastMax ?? ''} onChange={e => set({ lastMax: num(e.target.value) })} />{x(k)}</span></label>;
      case 'age': return <label key={k}>Age<span className="dlrange"><input inputMode="numeric" placeholder="from" value={g.ageMin ?? ''} onChange={e => set({ ageMin: num(e.target.value) })} />
        <input inputMode="numeric" placeholder="to" value={g.ageMax ?? ''} onChange={e => set({ ageMax: num(e.target.value) })} />{x(k)}</span></label>;
      case 'words': return <label key={k}>Company or job has<span className="dlrange"><input className="dlwords" placeholder="UPS, FedEx" value={g.words ?? ''} onChange={e => set({ words: e.target.value })} />{x(k)}</span></label>;
      case 'notWords': return <label key={k}>Company or job doesn&rsquo;t have<span className="dlrange"><input className="dlwords" placeholder="Amazon, Walmart" value={g.notWords ?? ''} onChange={e => set({ notWords: e.target.value })} />{x(k)}</span></label>;
      case 'noteWords': return <label key={k}>Notes have<span className="dlrange"><input className="dlwords" placeholder="spouse, veteran" value={g.noteWords ?? ''} onChange={e => set({ noteWords: e.target.value })} />{x(k)}</span></label>;
      case 'cities': return <label key={k}>City<span className="dlrange"><input className="dlwords" placeholder="Nashville, Memphis" value={g.cities ?? ''} onChange={e => set({ cities: e.target.value })} />{x(k)}</span></label>;
      case 'areaCodes': return <label key={k}>Area codes<span className="dlrange"><input className="dlwords" placeholder="615, 901" value={g.areaCodes ?? ''} onChange={e => set({ areaCodes: e.target.value })} />{x(k)}</span></label>;
      case 'lists': return <div className="dlf" key={k}>Their list<span className="dlrange"><MultiPick options={lists.map(l => [l, l])} value={g.lists ?? []} onChange={v => set({ lists: v })} />{x(k)}</span></div>;
      case 'quals': return <div className="dlf" key={k}>Qualifiers (all of)<span className="dlrange"><MultiPick options={quals.map(q => [q, q])} value={g.quals ?? []} onChange={v => set({ quals: v })} none="None saved yet" />{x(k)}</span></div>;
      case 'deck': return <label key={k}>From<span className="dlrange"><select value={g.deck ?? ''} onChange={e => set({ deck: e.target.value as Group['deck'] })}><option value="">Any list</option><option value="truckers">Truckers</option><option value="hardcards">Hardcards</option></select>{x(k)}</span></label>;
    }
    return null;
  };
  const left = FILTERS.filter(f => !shown.includes(f));
  return <div className="dlg">
    <span className="dln">{n}</span>
    <div className="dlf">Who<MultiPick options={PICKS} value={picks} onChange={v => set({ picks: v as PickKind[], pick: (v[0] as PickKind) ?? 'any' })} any="Anyone" /></div>
    <label>States<StatesInput value={g.states} known={states} onChange={v => set({ states: v })} /></label>
    <div className="dlf">Time zones<MultiPick options={LIST_ZONES} value={zones} onChange={v => set({ zones: v, zone: '' })} /></div>
    {shown.map(f => field(f.key))}
    {left.length > 0 && <label>More<select value="" onChange={e => e.target.value && setExtra(x => [...x, e.target.value])}><option value="">+ Add a filter</option>{left.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>}
    <label>How many<input className="dltake" inputMode="numeric" placeholder="All" value={g.take ?? ''} onChange={e => set({ take: num(e.target.value) })} /></label>
    <span className="dlcount"><b>{count?.took ?? 0}</b> of {count?.match ?? 0}</span>
    {onRemove && <button className="bkx" aria-label="Remove this group" onClick={onRemove}>✕</button>}
  </div>;
}

/** Pick several: a button that says what's picked, opening a list of checkboxes. Nothing picked = any. */
export function MultiPick({ options, value, onChange, any = 'Any', none = 'Nothing to pick' }: { options: readonly (readonly [string, string])[]; value: string[]; onChange: (v: string[]) => void; any?: string; none?: string }) {
  const [open, setOpen] = useState(false);
  const label = value.length ? value.map(v => options.find(o => o[0] === v)?.[1] ?? v).join(', ') : any;
  return <span className="mpick" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button type="button" className="mpbtn" title={label} onClick={() => setOpen(o => !o)}>{label} ▾</button>
    {open && <span className="mplist" tabIndex={-1}>
      {options.length === 0 && <span className="muted small">{none}</span>}
      {options.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={value.includes(k)} onChange={e => onChange(e.target.checked ? [...value, k] : value.filter(v => v !== k))} /> {l}</label>)}
      {value.length > 0 && <button type="button" className="linkish small" onClick={() => onChange([])}>Clear ({any})</button>}
    </span>}
  </span>;
}

/** States typed as "TX, FL"; kept as typed until the box loses focus, with the known states suggested. */
function StatesInput({ value, known, onChange }: { value: string[]; known: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState(value.join(', '));
  const parse = (x: string) => x.toUpperCase().split(/[^A-Z]+/).filter(s => s.length === 2);
  const bad = parse(t).filter(s => !known.includes(s));
  return <><input className="dlstates" placeholder="Any, or TX, FL" value={t} onChange={e => { setT(e.target.value); onChange(parse(e.target.value)); }} title={`Your contacts are in: ${known.join(', ')}`} />
    {bad.length > 0 && <small className="warn">None in {bad.join(', ')}</small>}</>;
}

// ---- Saved filters on the Contacts tab ----
export interface SavedFilter { name: string; view: string; list: string; q: string; state: string; deck: string; status?: string }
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
        <button className="lpicknew" onClick={() => { setOpen(false); onBuild(); }}>+ Make a list (any mix: zones, states, age, company, dials…)</button>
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
