'use client';
// The agent's own say over Today (George, 2026-11-26): call next, add to Today, replace, pause, rest 75 days,
// resume, send back to the library, and their own Today settings. Shared by Today, Contacts and anywhere a contact shows.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { holdLabel, isHeld, REST_DAYS } from '../../src/rules/hold';
import { DEFAULT_CONFIG } from '../../src/rules/config';
import { Dialog, TZ } from './shared';
import { dncSince, DNC_HOLD_MS, inDncHold, mayLift } from '../../src/optout/mark';
import { optedOut } from '../../src/optout/optOut';
import { addFound, badDates, badToFind, doneLooking, inUse } from '../../src/contacts/badNumbers';
import { fmtPhone } from '../../src/contacts/phones';
import { md, mdTime } from '../../src/rules/time';

type D = ReturnType<typeof useDialer>;
export type MenuEntry = [string, () => void, string?];

/** Right-click (or ⋯) menu. Closes on a click elsewhere, scroll or Escape. */
export function CtxMenu({ at, entries, onClose }: { at: { x: number; y: number }; entries: MenuEntry[]; onClose: () => void }) {
  useEffect(() => {
    const t0 = Date.now();
    const off = () => onClose();
    const scrolled = () => { if (Date.now() - t0 > 250) onClose(); };   // the click that opened it can scroll the list a little
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', off); window.addEventListener('scroll', scrolled, true); window.addEventListener('resize', off); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('scroll', scrolled, true); window.removeEventListener('resize', off); window.removeEventListener('keydown', key); };
  }, [onClose]);
  if (!entries.length) return null;
  const x = Math.min(at.x, window.innerWidth - 220), y = Math.min(at.y, window.innerHeight - entries.length * 34 - 16);
  return <div className="ctxmenu" style={{ left: x, top: y }} role="menu" onPointerDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
    {entries.map(([label, run, tone]) => <button key={label} role="menuitem" className={tone ?? ''} onClick={() => { onClose(); run(); }}>{label}</button>)}
  </div>;
}

/** What an agent can do with one of their contacts, as menu entries. `onToday` = the contact is on Today right now. */
export function contactEntries(d: D, c: Contact, opts: { onToday: boolean; askRemove: (ids: string[]) => void; mail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void }): MenuEntry[] {
  const now = Date.now(), held = isHeld(c, now), pinned = d.pins.some(p => p.id === c.id);
  return [
    ['Call next', () => d.pin(c.id, true)],
    ...(!opts.onToday ? [['Add to Today', () => d.pin(c.id)] as MenuEntry] : []),
    ...(opts.onToday ? [[pinned ? 'Take off Today' : 'Replace (off Today today)', () => (pinned ? d.unpin(c.id) : d.replace(c.id))] as MenuEntry] : []),
    ...(held ? [[`Resume (${holdLabel(c, now, TZ).toLowerCase()})`, () => d.resume(c.id)] as MenuEntry]
      : [['Pause until I resume', () => d.hold(c.id, 'pause')] as MenuEntry, [`Rest ${REST_DAYS} days`, () => d.hold(c.id, 'rest')] as MenuEntry]),
    ...(opts.mail ? [['Email meeting introduction…', () => opts.mail!(c, 'intro')] as MenuEntry, ['Email meeting overview…', () => opts.mail!(c, 'meeting')] as MenuEntry, ['Email policy summary…', () => opts.mail!(c, 'sale')] as MenuEntry, ['Email no-cost benefits…', () => opts.mail!(c, 'nosale')] as MenuEntry, ['Health questions…', () => opts.mail!(c, 'health')] as MenuEntry, ['Fill questionnaires…', () => opts.mail!(c, 'forms')] as MenuEntry, ['Cash value…', () => opts.mail!(c, 'cv')] as MenuEntry, ['Ask Spotter about this client…', () => opts.mail!(c, 'arc')] as MenuEntry] : []),
    ['Move back to the contact library…', () => opts.askRemove([c.id]), 'danger'],
  ];
}

const REASONS = ['Long-time no-show', 'Not my state', 'Wrong person', 'Too many tries'];
export function RemoveDialog({ d, ids, agentName, onClose, onMoved }: { d: D; ids: string[]; agentName: string; onClose: () => void; onMoved?: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const names = ids.map(id => d.byId.get(id)).filter(Boolean).map(c => `${c!.first} ${c!.last}`);
  return <Dialog title={names.length === 1 ? `Move ${names[0]} back to the contact library?` : `Move ${names.length} contacts back to the contact library?`} onClose={onClose}>
    <div className="newev">
      <p className="hint">They come off this list and go back to the contact library with all their notes and call history, ready to give to someone else.</p>
      <div className="chips">{REASONS.map(r => <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>)}</div>
      <label className="nefull"><span>Why (optional)</span><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Helps whoever gets them next" /></label>
      <div className="bar"><span className="muted" />
        <button className="btn" onClick={onClose}>Keep</button>
        <button className="btn danger" disabled={busy} onClick={async () => { setBusy(true); try { await d.removeToLibrary(ids, reason.trim(), agentName); onMoved?.(); onClose(); } catch { d.say('Return failed. Your contacts are still here.', 'warn'); setBusy(false); } }}>{busy ? 'Moving…' : names.length === 1 ? 'Move to library' : `Move ${names.length} to library`}</button>
      </div>
    </div>
  </Dialog>;
}

/** The agent's own Today settings on top of the team rules: how many, the fresh/retry mix, which lists. */
export function TodaySettings({ d, onClose }: { d: D; onClose: () => void }) {
  const p = d.prefs;
  const lists = [...new Set(d.contacts.map(c => c.list))].filter(l => l !== 'Hardcards').sort();
  const [size, setSize] = useState(p.listSize ?? DEFAULT_CONFIG.listSize);
  const [mix, setMix] = useState<number | null>(p.freshShare ?? null);
  const [off, setOff] = useState<Set<string>>(new Set(p.offLists ?? []));
  const [zoff, setZoff] = useState<Set<string>>(new Set(p.zonesOff ?? []));
  const [focus, setFocus] = useState<string[]>(p.focus ?? []);
  // a dial range for new and retry contacts, e.g. under 5 dials (George, 2026-12-18); the three buttons are shortcuts for it
  const [minD, setMinD] = useState<number | null>(p.minDials ?? null);
  const [maxD, setMaxD] = useState<number | null>(p.maxDials ?? null);
  const dials = maxD === 0 && minD == null ? 'fresh' : minD === 1 && maxD == null ? 'retries' : minD == null && maxD == null ? 'all' : 'custom';
  const setDials = (k: 'all' | 'fresh' | 'retries') => { setMinD(k === 'retries' ? 1 : null); setMaxD(k === 'fresh' ? 0 : null); };
  const numIn = (v: string) => (v.trim() === '' || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
  // the companies with the most contacts, to pick from
  const topCos = useMemo(() => { const m = new Map<string, number>(); for (const c of d.contacts) { const k = (c.company || '').trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => ({ k, n })); }, [d.contacts]);
  const [coText, setCoText] = useState('');
  const zones = ['ET', 'CT', 'MT', 'PT', 'AKT', 'HT'];
  const count = (l: string) => d.contacts.filter(c => c.list === l).length;
  const save = () => { d.setPrefs({ listSize: size, freshShare: mix ?? undefined, offLists: [...off], zonesOff: [...zoff], focus,
    ...(minD != null ? { minDials: minD } : {}), ...(maxD != null ? { maxDials: maxD } : {}) }); d.reSort(); d.say('Today settings saved. Your list was re-sorted.'); onClose(); };
  return <Dialog title="My Today" onClose={onClose}>
    <div className="newev">
      <label><span>Contacts on Today: <b>{size}</b></span><input type="range" min={25} max={500} step={25} value={size} onChange={e => setSize(+e.target.value)} /></label>
      <div><span className="hint">Who to call</span>
        <div className="seg mini" role="group" aria-label="Who to call">{([['all', 'Everyone'], ['fresh', 'Fresh only'], ['retries', 'Retries only']] as const).map(([k, l]) =>
          <button key={k} className={dials === k ? 'on' : ''} onClick={() => setDials(k)}>{l}</button>)}</div>
        <div className="dialrange"><span>Dials so far: from</span>
          <input inputMode="numeric" placeholder="0" aria-label="Fewest dials" value={minD ?? ''} onChange={e => setMinD(numIn(e.target.value))} />
          <span>to</span>
          <input inputMode="numeric" placeholder="any" aria-label="Most dials" value={maxD ?? ''} onChange={e => setMaxD(numIn(e.target.value))} />
          <small className="muted">{maxD != null ? `Only contacts dialed ${minD ? `${minD} to ` : ''}${maxD} time${maxD === 1 ? '' : 's'}${minD ? '' : ' or fewer'}` : minD ? `Only contacts dialed ${minD}+ times` : 'Any number of dials'}</small></div></div>
      <label><span>Mix: {mix == null ? 'team setting (changes through the day)' : `${Math.round(mix * 100)}% fresh contacts, ${100 - Math.round(mix * 100)}% retries`}</span>
        <input type="range" min={0.1} max={0.9} step={0.05} value={mix ?? 0.3} onChange={e => setMix(+e.target.value)} /></label>
      {mix != null && <button className="linkish" onClick={() => setMix(null)}>Use the team setting</button>}
      <div><span className="hint">Lists on Today</span>
        <div className="chips">{lists.map(l => <button key={l} className={`chip ${off.has(l) ? '' : 'on'}`} onClick={() => setOff(s => { const n = new Set(s); if (n.has(l)) n.delete(l); else n.add(l); return n; })}>
          {off.has(l) ? '○' : '✓'} {l} <small>{count(l)}</small></button>)}</div></div>
      <div><span className="hint">Time zones on Today</span>
        <div className="chips">{zones.map(z => <button key={z} className={`chip ${zoff.has(z) ? '' : 'on'}`} onClick={() => setZoff(s => { const n = new Set(s); if (n.has(z)) n.delete(z); else n.add(z); return n; })}>
          {zoff.has(z) ? '○' : '✓'} {z}</button>)}</div></div>
      <div><span className="hint">Companies first {focus.length ? '' : '(none: everyone mixed as usual)'}</span>
        <div className="chips">{topCos.map(({ k, n }) => { const on = focus.some(f => f.toLowerCase() === k.toLowerCase());
          return <button key={k} className={`chip ${on ? 'on' : ''}`} onClick={() => setFocus(f => (on ? f.filter(x => x.toLowerCase() !== k.toLowerCase()) : [...f, k]))}>{on ? '✓' : '+'} {k} <small>{n}</small></button>; })}
          {focus.filter(f => !topCos.some(t => t.k.toLowerCase() === f.toLowerCase())).map(f => <button key={f} className="chip on" onClick={() => setFocus(x => x.filter(y => y !== f))}>✓ {f}</button>)}</div>
        <div className="row" style={{ display: 'flex', gap: 8, marginTop: 6 }}><input placeholder="Another company or job, e.g. FedEx or driver" value={coText} onChange={e => setCoText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && coText.trim()) { setFocus(f => [...f, coText.trim()]); setCoText(''); } }} />
          <button className="btn sm" disabled={!coText.trim()} onClick={() => { setFocus(f => [...f, coText.trim()]); setCoText(''); }}>Add</button></div></div>
      <p className="hint">Callbacks, appointments and follow-ups still come first, whatever their dials. Right-click any contact to call them next, add them, pause them or rest them.</p>
      <div className="bar"><span className="muted" />
        <button className="btn" onClick={() => { d.setPrefs({}); d.reSort(); onClose(); }}>Reset to team rules</button>
        <button className="btn primary" onClick={save}>Save</button></div>
    </div>
  </Dialog>;
}

/** Shows when a contact is paused or resting, with Resume. */
export function HoldNote({ d, c }: { d: D; c: Contact }) {
  const l = holdLabel(c, Date.now(), TZ);
  return l ? <p className="holdnote">{l}. Off your Today list. <button className="linkish" onClick={() => d.resume(c.id)}>Resume</button></p> : null;
}

/** Who is signed in, for taking a contact off Do Not Call. `lift` saves it for the whole team; it throws with the reason when it can't. */
export const DncContext = createContext<{ me: string; admin: boolean; lift: (c: Contact, reason: string) => Promise<void> } | null>(null);

/** On a contact marked Do Not Call: what happens next, and the way back from a mistake (George, 2027-01-01). */
export function DncNote({ c, now }: { c: Contact; now: number }) {
  const dnc = useContext(DncContext);
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!optedOut(c)) return null;
  const at = dncSince(c), hold = inDncHold(c, now), can = !!dnc && mayLift(c, { id: dnc.me, admin: dnc.admin }, now);
  const until = at != null ? mdTime(at + DNC_HOLD_MS, TZ) : '', stays = c.list === 'Hardcards' || c.list === 'POS';
  const go = async () => {
    if (!why.trim() || busy || !dnc) return;
    setBusy(true); setErr('');
    try { await dnc.lift(c, why.trim()); setOpen(false); setWhy(''); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return <div className="dncnote" role="note">
    <b>Do Not Call{at != null ? ` since ${md(at, TZ)}` : ''}.</b> Calls and texts to every number here are blocked.
    {hold && (can && !dnc!.admin ? <> If it was a mistake, you can fix it until {until}.{stays ? '' : ' After that it goes to the contact library.'}</> : !stays && <> Goes to the contact library after {until}.</>)}
    {!can && <> Only George can take it off.</>}
    {can && !open && <div><button className="btn sm" onClick={() => setOpen(true)}>{dnc!.admin ? 'Clear Do Not Call' : 'Marked by mistake'}</button></div>}
    {can && open && <div className="dncwhy">
      <input autoFocus maxLength={200} aria-label="Why it was a mistake" placeholder="Short reason, e.g. pressed the wrong key" value={why} onChange={e => setWhy(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') void go(); if (e.key === 'Escape') setOpen(false); }} />
      <button className="btn sm primary" disabled={!why.trim() || busy} onClick={() => void go()}>{busy ? 'Saving…' : 'Take off Do Not Call'}</button>
      <button className="linkish" onClick={() => setOpen(false)}>Cancel</button>
      <small>{dnc!.admin ? '' : 'George sees this. '}If they texted STOP, texts stay blocked.</small></div>}
    {err && <div role="alert"><b>{err}</b></div>}
  </div>;
}

/** On a contact with a number marked bad: which one, what Dispatch dials now, and a box for the right one (George, 2027-01-01). */
export function BadNote({ c, d }: { c: Contact; d: D }) {
  const [num, setNum] = useState('');
  const [err, setErr] = useState('');
  const bad = badToFind(c);
  const dates = useMemo(() => (bad.length ? badDates(d.log) : null), [bad.length, d.log]);
  if (!bad.length || c.pos) return null;
  const use = inUse(c);
  const save = () => {
    const r = addFound(c, num, d.contacts, Date.now(), TZ);
    if ('error' in r) { setErr(r.error); return; }
    d.batch('new number', { changed: [r.contact] }, `${c.first} ${c.last}: new number saved${use ? `, ${use} is the backup now` : ''}.`);
    setNum(''); setErr('');
  };
  return <div className="badnote">
    <div><b>Marked bad:</b> {bad.map(n => { const at = dates?.get(`${c.id}|${n}`); return `${fmtPhone(n)}${at ? ` on ${md(at, TZ)}` : ''}`; }).join(', ')}. {use ? <>Dialing {use} for now.</> : 'No other number yet.'}
      {/^https:\/\//.test(c.linkedin) && <> <a href={c.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></>}</div>
    <div className="dncwhy"><input inputMode="tel" aria-label="The right number" placeholder="Found the right number? Type it here" value={num} onChange={e => { setNum(e.target.value); setErr(''); }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') save(); }} />
      <button className="btn sm primary" disabled={!num.trim()} onClick={save}>Save number</button>
      <button className="linkish" title="Takes this contact out of Bad numbers. Nothing else changes." onClick={() => d.batch('stop looking', { changed: [doneLooking(c)] }, `${c.first} ${c.last} is out of Bad numbers.`)}>Stop looking</button></div>
    {err && <div role="alert"><b>{err}</b></div>}
  </div>;
}
