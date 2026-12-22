'use client';
// POS (George, 2026-12-21): existing policyholders handed over on Impact. Worked the way Impact Mobile works them: an
// inbox of households, and each household on its own detail page (‹ Inbox, "3 / 294", up/down to the previous or
// next household). The page holds the household's people and every number (a number the form marked DO NOT CALL shows
// so, in red, and can be edited), big action buttons (a Call button per number, Text, Callback, Booked, Pres done,
// No show, Refused), comments, then the policy laid out like Impact with the household's other policies under
// "Associated Household Policies". Each number keeps its own last result; the next number to try moves up on its own.
// Policies come in through Import: paste the policy text (one household page or many), preview, then save.
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { tagKind, tagShort } from '../../src/rules/tags';
import { fmtPhone, digits10 } from '../../src/contacts/phones';
import { notesNewestFirst } from '../../src/rules/notes';
import { md, mdTime } from '../../src/rules/time';
import {
  GRID_LEFT, GRID_RIGHT, isPos, parsePolicies, planPosImport, posImportChanges, policyLine, totalCoverage, peopleOf, callable, needsFixing,
  fixOf, markNumber, setNumber, addNumber, removeNumber, addPerson, renamePerson, allNumbers, type PosImportLine, type PosPolicy, type PosNumResult, type PosNumber,
} from '../../src/pos/policy';
import { Dialog, TZ, NoteText } from './shared';

type D = ReturnType<typeof useDialer>;
export type PosAction = 'callback' | 'appt' | 'sold' | 'presented' | 'noshow' | 'notint' | 'text';
type Tab = 'all' | 'fresh' | 'noanswer' | 'booked' | 'presented' | 'refused' | 'fix' | 'nonum';
const TABS: [Tab, string][] = [['all', 'All'], ['fresh', 'Not called yet'], ['noanswer', 'No answer / message'], ['booked', 'Callbacks & booked'],
  ['presented', 'Presented & sold'], ['refused', 'Refused'], ['fix', 'Numbers to fix'], ['nonum', 'No number']];
type Sort = 'work' | 'newest' | 'name' | 'city';

let idSeq = 0;
const newId = () => `pos-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;
const phone = (s: string) => (s ? fmtPhone(s) ?? s : '');
const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const hasNum = (c: Contact) => !!(c.phone || c.backup);
const isOpen = (c: Contact) => ['callback', 'scheduled', 'noshow'].includes(tagKind(c.tag));
function inTab(c: Contact, t: Tab) {
  const k = tagKind(c.tag);
  if (t === 'fresh') return hasNum(c) && !c.dials;
  if (t === 'noanswer') return c.dials > 0 && k === 'none';
  if (t === 'booked') return isOpen(c);
  if (t === 'presented') return k === 'presented' || k === 'sold' || k === 'calledInto';
  if (t === 'refused') return k === 'notInterested' || k === 'dnc';
  if (t === 'fix') return needsFixing(c) > 0;
  if (t === 'nonum') return !hasNum(c);
  return true;
}
/** Work order: due callbacks first, then never called, then fewest dials, longest since the last dial. */
function rank(c: Contact, now: number) {
  const k = tagKind(c.tag);
  if ((k === 'callback' || k === 'scheduled') && c.callAt != null && c.callAt <= now + 30 * 60_000) return 0;
  if (!hasNum(c)) return 5;
  if (['sold', 'dnc', 'notInterested', 'bad', 'presented'].includes(k)) return 4;
  if (isOpen(c)) return 3;
  return c.dials ? 2 : 1;
}
const RES_LABEL: Record<PosNumResult, string> = { noanswer: 'No answer', vm: 'Left message', wrong: 'Wrong number', reached: 'Reached' };
const lastActivity = (c: Contact) => (c.tag ? tagShort(c.tag) : c.dials ? 'No answer' : '');

export function PosPage({ d, onCallNumber, onAction, onDialDeck, canImport, inCall, openFirst, onOpened }: {
  d: D; onCallNumber: (c: Contact, numId: string) => void; onAction: (c: Contact, a: PosAction) => void; onDialDeck: () => void; canImport: boolean; inCall: boolean;
  /** open this household (from Contacts) */ openFirst?: string | null; onOpened?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<Sort>('work');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const all = useMemo(() => d.contacts.filter(isPos), [d.contacts]);
  const counts = useMemo(() => Object.fromEntries(TABS.map(([t]) => [t, all.filter(c => inTab(c, t)).length])) as Record<Tab, number>, [all]);
  const rows = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const digits = q.replace(/\D/g, '');
    const by: Record<Sort, (a: Contact, b: Contact) => number> = {
      work: (a, b) => rank(a, d.now) - rank(b, d.now) || (a.callAt ?? Infinity) - (b.callAt ?? Infinity) || a.dials - b.dials || (a.lastDialed ?? 0) - (b.lastDialed ?? 0) || a.seq - b.seq,
      newest: (a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0) || a.seq - b.seq,
      name: (a, b) => `${a.last} ${a.first}`.localeCompare(`${b.last} ${b.first}`),
      city: (a, b) => a.city.localeCompare(b.city) || a.last.localeCompare(b.last),
    };
    return all.filter(c => inTab(c, tab)).filter(c => {
      if (!words.length) return true;
      const pols = c.pos?.policies ?? [];
      const hay = `${c.first} ${c.last} ${c.city} ${c.state} ${pols.map(p => p.zip).join(' ')} ${c.email ?? ''} ${peopleOf(c).map(p => p.name).join(' ')} ${pols.map(p => p.policyNumber).join(' ')}`.toLowerCase();
      return words.every(w => hay.includes(w)) || (digits.length >= 4 && peopleOf(c).some(p => p.numbers.some(n => n.num.includes(digits))));
    }).sort(by[sort]);
  }, [all, tab, q, sort, d.now]);
  // the list a household was opened from stays in its order while the agent works through it (a result would re-sort it)
  const [order, setOrder] = useState<string[]>([]);
  const openHouse = (id: string) => { setOrder(rows.map(c => c.id)); setOpenId(id); };
  // George 2026-12-21: households are scrolled through one page at a time like Impact Mobile; the list is an option
  const [view, setView0] = useState<'page' | 'list'>('page');
  useEffect(() => { try { if (localStorage.getItem('dispatch-pos-view') === 'list') setView0('list'); } catch { /* no storage */ } }, []);
  const setView = (v: 'page' | 'list') => { setView0(v); try { localStorage.setItem('dispatch-pos-view', v); } catch { /* no storage */ } };
  useEffect(() => { if (openFirst && d.byId.get(openFirst)) { openHouse(openFirst); onOpened?.(); } }, [openFirst]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (view === 'page' && !openId && rows.length && !q) openHouse(rows[0].id); }, [view, openId, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const calledToday = all.filter(c => c.lastDialed != null && c.lastDialed >= new Date(d.now).setHours(0, 0, 0, 0)).length;
  const cover = all.reduce((s, c) => s + totalCoverage(c.pos), 0);
  const cur = openId ? d.byId.get(openId) : undefined;

  if (cur) {
    const i = order.indexOf(cur.id);
    return <>
      <Household c={cur} d={d} pos={i} total={order.length} inCall={inCall} onCallNumber={onCallNumber} onAction={onAction}
        onBack={() => { setView('list'); setOpenId(null); }} onGo={step => { const id = order[i + step]; if (id) setOpenId(id); }}
        extra={canImport ? <button className="btn" onClick={() => setImporting(true)}>Import policies</button> : null} />
      {importing && <PosImport d={d} onClose={() => setImporting(false)} />}
    </>;
  }
  return (
    <>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">Existing policyholders from Impact</div>
          <h1>POS</h1>
          <div className="passbar"><span>Click a name to open the household. Work it, then the down arrow takes you to the next one.</span></div>
        </div>
        <div className="strip s4">
          {([['Households', all.length, 'blue'], ['Not called yet', counts.fresh, 'green'], ['Called today', calledToday, ''],
            ['Coverage on file', cover ? money(cover) : '—', 'amber']] as [string, number | string, string][])
            .map(([l, v, tone]) => <div className="cell" key={l}><span>{l}</span><b className={tone}>{typeof v === 'number' ? v.toLocaleString('en-US') : v}</b></div>)}
        </div>
      </section>

      <main className="work single">
        <section className="panel queue">
          <div className="toolbar posinbox">
            <label>Last activity<select value={tab} onChange={e => setTab(e.target.value as Tab)}>{TABS.map(([t, l]) => <option key={t} value={t}>{l} ({counts[t]})</option>)}</select></label>
            <label>Sort by<select value={sort} onChange={e => setSort(e.target.value as Sort)}>
              <option value="work">Who to call first</option><option value="newest">Assign date, newest first</option><option value="name">Name</option><option value="city">City</option></select></label>
            <input className="libq" type="search" placeholder="Search name, zip, policy #, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search POS" />
            <span className="tbtns">
              {canImport && <button className="btn" onClick={() => setImporting(true)}>Import policies</button>}
              <button className="btn" disabled={!all.some(hasNum)} onClick={onDialDeck} title="Today switches to your POS households, with auto-dial and the usual result keys">Power dial in Today</button>
              <button className="btn primary" disabled={!rows.length} onClick={() => { setView('page'); openHouse(rows[0].id); }}>Page view, one at a time</button>
            </span>
          </div>
          {!all.length ? <div className="empty posempty">
            <b>No POS households yet.</b>
            <p>{canImport ? 'Press Import policies and paste the policy text from Impact (a whole household page is fine). Paste one or many at once; you see every one before anything saves.' : 'Your POS households show here once they are imported.'}</p>
          </div> : <div className="tscroll tall">
            <table className="qt pos">
              <thead><tr><th>Name</th><th>City</th><th>Zip</th><th>Numbers</th><th>Policy</th><th className="num">Dials</th><th>Last called</th><th>Last activity</th></tr></thead>
              <tbody>
                {rows.map(c => {
                  const pols = c.pos?.policies ?? [], p = pols[0], nums = peopleOf(c).flatMap(x => x.numbers);
                  const left = callable(c).filter(x => !x.n.last).length, fix = nums.filter(n => !n.num).length;
                  return <tr key={c.id} onClick={() => openHouse(c.id)}>
                    <td className="strong"><span className="poslink">{(p?.name || `${c.last}, ${c.first}`).toUpperCase()}</span>{pols.length > 1 && <span className="poscomb">Combined ({pols.length - 1})</span>}</td>
                    <td>{c.city}</td>
                    <td className="tnum">{p?.zip ?? ''}</td>
                    <td>{nums.filter(n => n.num).length}{left ? <small className="muted"> · {left} not tried</small> : null}{fix ? <span className="posdnc">{fix} DO NOT CALL</span> : null}</td>
                    <td title={pols.map(policyLine).join('\n')}>{p ? policyLine(p) : ''}</td>
                    <td className="num">{c.dials}</td>
                    <td className="tnum">{c.lastDialed ? mdTime(c.lastDialed, TZ) : <span className="muted">Never</span>}</td>
                    <td>{lastActivity(c) ? <span className="pill">{lastActivity(c)}{c.callAt && isOpen(c) ? ` · ${md(c.callAt, TZ)}` : ''}</span> : ''}</td>
                  </tr>;
                })}
                {!rows.length && <tr><td colSpan={8} className="muted">Nobody here{q ? ' for that search' : ''}.</td></tr>}
              </tbody>
            </table>
          </div>}
        </section>
      </main>
      {importing && <PosImport d={d} onClose={() => setImporting(false)} />}
    </>
  );
}

const Ic = ({ d: p }: { d: string }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={p} /></svg>;
const IC = {
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  mobile: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  text: 'M4 4h16v12H5.2L4 17.2zM8 9h8M8 12h5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  check: 'M20 6 9 17l-5-5',
  star: 'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
  noshow: 'M4 12h16M6 6l12 12',
  refused: 'M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM18 9l-6 6M12 9l6 6',
  pin: 'M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  nav: 'M3 11l18-8-8 18-2-8z',
  pad: 'M6 4h.01M12 4h.01M18 4h.01M6 10h.01M12 10h.01M18 10h.01M6 16h.01M12 16h.01M18 16h.01M12 21h.01',
  up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', back: 'M15 18l-6-6 6-6',
};

/** One household on its own page, like Impact Mobile's lead detail. */
function Household({ c, d, pos, total, inCall, onCallNumber, onAction, onBack, onGo, extra }: {
  c: Contact; d: D; pos: number; total: number; inCall: boolean; onCallNumber: (c: Contact, numId: string) => void; onAction: (c: Contact, a: PosAction) => void; onBack: () => void; onGo: (step: number) => void; extra?: ReactNode;
}) {
  const [pad, setPad] = useState(false);
  /** Call any number: one already on the household keeps its history; a new one is added to the insured first (George, 2026-12-21). */
  const callNum = (raw: string) => {
    const num = digits10(raw);
    if (num.length !== 10) return;
    const have = allNumbers(c).find(x => x.n.num === num);
    if (have) { onCallNumber(c, have.n.id); return; }
    const who = peopleOf(c).find(p => p.roles.includes('Insured')) ?? peopleOf(c)[0];
    if (!who) return;
    const c2 = addNumber(c, who.id, num, 'Other');
    const added = allNumbers(c2).find(x => x.n.num === num);
    if (added) onCallNumber(c2, added.n.id);
  };
  const pols = c.pos?.policies ?? [];
  const main = pols.find(p => !p.assocOf) ?? pols[0];
  const others = pols.filter(p => p !== main);
  const people = peopleOf(c);
  const nums = people.flatMap(pp => pp.numbers.filter(n => n.num).map(n => ({ pp, n })));
  const next = callable(c)[0];
  const k = tagKind(c.tag);
  // keyboard: up/down (or K/J) move between households, Esc back to the inbox, when not typing
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); onGo(1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); onGo(-1); }
      else if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onGo, onBack]);
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [c.id]);
  const addr = main ? `${main.street}, ${main.city}, ${main.state} ${main.zip}` : `${c.city}, ${c.state}`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
  const navTo = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`;
  const act = (a: PosAction) => onAction(c, a);
  return <div className="posdetail">
    <div className="posnav">
      <button className="btn" onClick={onBack} title="See every household in a list"><Ic d={IC.back} /> List view</button>
      <b>{pos >= 0 ? `${pos + 1} / ${total}` : ''}</b>
      <span className="posnavr">
        {extra}
        <button className="btn sq" disabled={pos <= 0} onClick={() => onGo(-1)} title="Previous household (↑)" aria-label="Previous household"><Ic d={IC.up} /></button>
        <button className="btn sq" disabled={pos < 0 || pos >= total - 1} onClick={() => onGo(1)} title="Next household (↓)" aria-label="Next household"><Ic d={IC.down} /></button>
      </span>
    </div>

    <section className="panel poshead">
      <div className="poswho">
        <NameEdit name={`${c.last}, ${c.first}`.toUpperCase()} big onSave={v => { const [l, f] = v.includes(',') ? v.split(',').map(x => x.trim()) : [v.split(' ').slice(-1)[0], v.split(' ').slice(0, -1).join(' ')];
          d.batch('POS edit', { changed: [{ ...c, first: titleCase(f ?? ''), last: titleCase(l ?? '') }] }, 'Name saved.'); }} />
        {main && <div className="poskvline"><span>Owner:</span> {main.owners || main.owner || '—'}</div>}
        {main?.language && <div className="poskvline"><span>Language:</span> {main.language}</div>}
        {c.email && <div className="poskvline"><span>Email:</span> {c.email.toUpperCase()}</div>}
        <div className="posaddr"><b>{main?.street || ''}</b><div>{[main?.city ? titleCase(main.city) : c.city, main?.state || c.state, main?.zip].filter(Boolean).join(', ')}</div></div>
        <div className="posmeta">{c.dials} dial{c.dials === 1 ? '' : 's'}{c.lastDialed ? ` · last ${mdTime(c.lastDialed, TZ)}` : ''}{c.tag ? <span className="pill">{tagShort(c.tag)}{c.callAt && isOpen(c) ? ` · ${mdTime(c.callAt, TZ)}` : ''}</span> : null}</div>
      </div>
      <PeoplePanel c={c} d={d} />
      <div className="posmaps">
        <a href={maps} target="_blank" rel="noreferrer"><Ic d={IC.pin} />Map it</a>
        <a href={navTo} target="_blank" rel="noreferrer"><Ic d={IC.nav} />Navigate</a>
      </div>
    </section>

    <section className="panel posacts" aria-label="Actions">
      {nums.map(({ pp, n }) => <button key={n.id} className={`posact call ${next?.n.id === n.id ? 'next' : ''} ${n.last?.result === 'wrong' ? 'off' : ''}`} disabled={inCall || n.last?.result === 'wrong'}
        onClick={() => onCallNumber(c, n.id)} title={`${pp.name} · ${phone(n.num)}${n.last ? ` · ${RES_LABEL[n.last.result]} ${md(n.last.at, TZ)}` : ' · not tried yet'}`}>
        <Ic d={/mobile|cell/i.test(n.label) ? IC.mobile : IC.phone} />
        <b>Call {people.length > 1 && !pp.roles.includes('Insured') ? `${pp.name.split(' ')[0]}'s ${n.label.toLowerCase()}` : n.label}</b>
        <small>{phone(n.num)}{next?.n.id === n.id ? ' · next' : n.last ? ` · ${RES_LABEL[n.last.result]}` : ''}</small>
      </button>)}
      {!nums.length && <div className="posact off"><Ic d={IC.phone} /><b>No number</b><small>Add one above</small></div>}
      <button className="posact" disabled={!hasNum(c)} onClick={() => act('text')}><Ic d={IC.text} /><b>Send text</b></button>
      <button className="posact" onClick={() => act('callback')}><Ic d={IC.clock} /><b>Callback</b></button>
      <button className="posact" onClick={() => act('appt')}><Ic d={IC.cal} /><b>Book appointment</b></button>
      <button className="posact" onClick={() => act('presented')}><Ic d={IC.check} /><b>Pres done</b></button>
      <button className="posact good" onClick={() => act('sold')}><Ic d={IC.star} /><b>Sold</b></button>
      <button className="posact" disabled={k !== 'scheduled'} onClick={() => act('noshow')} title={k === 'scheduled' ? '' : 'Only for a booked appointment'}><Ic d={IC.noshow} /><b>No show</b></button>
      <button className="posact" onClick={() => act('notint')}><Ic d={IC.refused} /><b>Refused</b></button>
      <button className={`posact ${pad ? 'on' : ''}`} aria-expanded={pad} onClick={() => setPad(v => !v)}><Ic d={IC.pad} /><b>Dialpad</b></button>
    </section>
    {pad && <PosDialpad inCall={inCall} onCall={n => { callNum(n); }} onClose={() => setPad(false)} />}

    <PosNotes c={c} d={d} />

    <section className="panel posdetails">
      <h3>Policy Details</h3>
      <p className="hint">Click any phone number in a policy to call it.</p>
      {main && <PolicyCard p={main} onDial={inCall ? undefined : callNum} />}
      {others.length > 0 && <>
        <div className="posassoc">Associated Household Policies</div>
        {others.map(p => <PolicyCard key={p.policyNumber} p={p} assoc onDial={inCall ? undefined : callNum} />)}
      </>}
      <table className="rt posfacts"><tbody>
        <tr><th>Type</th><td>POS</td></tr>
        <tr><th>Assign date</th><td>{c.addedAt ? md(c.addedAt, TZ) : ''}</td></tr>
        <tr><th>Policies</th><td>{pols.length}{totalCoverage(c.pos) ? ` · ${money(totalCoverage(c.pos))} coverage` : ''}</td></tr>
      </tbody></table>
    </section>
  </div>;
}
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Everyone on the household's policies with their numbers. DO NOT CALL shows as written, in red, and can be edited. */
export function PeoplePanel({ c, d }: { c: Contact; d: D }) {
  const people = peopleOf(c);
  const [edit, setEdit] = useState<string | null>(null);      // number id being edited
  const [adding, setAdding] = useState<string | null>(null);  // person id getting a new number
  const [addOpen, setAddOpen] = useState(false);
  const save = (label: string, x: Contact, msg: string) => d.batch(label, { changed: [x] }, msg);
  const mark = (n: PosNumber, r: PosNumResult) => save('POS number', markNumber(c, n.id, r, Date.now()), `${phone(n.num)}: ${RES_LABEL[r]}.`);
  return <div className="pospeople">
    {people.map(pp => <div key={pp.id} className="posperson">
      <div className="pphead"><NameEdit name={pp.name} onSave={v => save('POS edit', renamePerson(c, pp.id, v), 'Name saved.')} />
        <span className="pproles">{pp.roles.join(' · ')}</span></div>
      {pp.numbers.map(n => <div key={n.id} className={`ppnum ${n.last?.result === 'wrong' ? 'wrong' : ''}`}>
        {edit === n.id ? <NumEdit n={n} onCancel={() => setEdit(null)} onSave={(num, label) => { save('POS edit', setNumber(c, n.id, { num, label }), 'Number saved.'); setEdit(null); }}
          onRemove={() => { save('POS edit', removeNumber(c, n.id), 'Number removed.'); setEdit(null); }} /> : <>
          <span className="pplabel">{n.label}:</span>
          {!n.num ? <FixSlot n={n} onSave={num => save('POS edit', setNumber(c, n.id, { num, label: n.label }), `${n.label} number saved.`)} onRemove={() => save('POS edit', removeNumber(c, n.id), 'Removed.')} /> : <>
          <span className="ppno">{phone(n.num)}</span>
          <span className="ppres">{n.last ? <span className={`ppst ${n.last.result}`}>{RES_LABEL[n.last.result]} · {md(n.last.at, TZ)}</span> : n.num ? <span className="ppst new">Not tried</span> : null}</span>
          {n.num && <select className="ppmark" value="" aria-label={`Mark ${phone(n.num)}`} onChange={e => { if (e.target.value) mark(n, e.target.value as PosNumResult); }}>
            <option value="">Mark…</option>{(Object.keys(RES_LABEL) as PosNumResult[]).map(r => <option key={r} value={r}>{RES_LABEL[r]}</option>)}</select>}
          <button className="linkish ppedit" onClick={() => setEdit(n.id)}>Edit</button>
          </>}
        </>}
      </div>)}
      {adding === pp.id ? <NumEdit n={{ id: '', num: '', label: 'Mobile' }} onCancel={() => setAdding(null)} onSave={(num, label) => { save('POS edit', addNumber(c, pp.id, num, label), 'Number added.'); setAdding(null); }} />
        : <button className="linkish ppadd" onClick={() => setAdding(pp.id)}>+ Add a number</button>}
    </div>)}
    {addOpen ? <FamilyForm onCancel={() => setAddOpen(false)} onSave={(name, rel, num, label) => {
      let x = addPerson(c, name, rel);
      if (num) { const pp = peopleOf(x)[peopleOf(x).length - 1]; x = addNumber(x, pp.id, num, label); }
      save('POS edit', x, `${name} added to the household.`); setAddOpen(false);
    }} /> : <button className="linkish ppadd" onClick={() => setAddOpen(true)}>+ Add a family member</button>}
  </div>;
}

const LABELS = ['Home', 'Mobile', 'Work', 'Other'];
const RELS = ['Spouse', 'Child', 'Parent', 'Sibling', 'Grandchild', 'Other family'];
const okNum = (s: string) => s.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length === 10;

/** A phone field that held words on the Impact form (like DO NOT CALL): shown as written, with a box for the right number. */
function FixSlot({ n, onSave, onRemove }: { n: PosNumber; onSave: (num: string) => void; onRemove: () => void }) {
  const [num, setNum] = useState('');
  return <span className="ppfix">
    <span className="posdnctext" title="Written on the Impact form instead of a number">{n.formText || 'No number'}</span>
    <form onSubmit={e => { e.preventDefault(); if (okNum(num)) onSave(num); }}>
      <input value={num} onChange={e => setNum(e.target.value)} placeholder={`Type the right ${n.label.toLowerCase()} number`} aria-label={`Right ${n.label} number`} inputMode="tel" />
      <button className="btn sm primary" disabled={!okNum(num)}>Save</button>
    </form>
    <button className="linkish danger" onClick={onRemove} title="No number to put here">Remove</button>
  </span>;
}

function FamilyForm({ onSave, onCancel }: { onSave: (name: string, rel: string, num: string, label: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(''), [rel, setRel] = useState('Spouse'), [num, setNum] = useState(''), [label, setLabel] = useState('Mobile');
  const ok = name.trim() && (!num.trim() || okNum(num));
  return <form className="ppnew fam" onSubmit={e => { e.preventDefault(); if (ok) onSave(name.trim(), rel, num.trim(), label); }}>
    <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Name" aria-label="Family member's name" />
    <select value={rel} onChange={e => setRel(e.target.value)} aria-label="Relationship">{RELS.map(r => <option key={r}>{r}</option>)}</select>
    <select value={label} onChange={e => setLabel(e.target.value)} aria-label="Kind of number">{LABELS.map(l => <option key={l}>{l}</option>)}</select>
    <input value={num} onChange={e => setNum(e.target.value)} placeholder="Phone (optional)" aria-label="Their phone" inputMode="tel" />
    <button className="btn sm primary" disabled={!ok}>Add</button><button type="button" className="btn sm" onClick={onCancel}>Cancel</button>
  </form>;
}

const PADKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
/** Dial a number by hand from the household (George, 2026-12-21). It is added to the household, so its result is kept. */
function PosDialpad({ inCall, onCall, onClose }: { inCall: boolean; onCall: (num: string) => void; onClose: () => void }) {
  const [num, setNum] = useState('');
  const dd = num.replace(/\D/g, '');
  return <section className="panel pospad" aria-label="Dialpad">
    <div className="kpdisp"><input autoFocus value={num} onChange={e => setNum(e.target.value.replace(/[^\d*#() -]/g, ''))} placeholder="Enter a number" aria-label="Number to call" inputMode="tel"
      onKeyDown={e => { if (e.key === 'Enter' && okNum(num) && !inCall) onCall(dd); if (e.key === 'Escape') onClose(); }} />
      {num && <button className="linkish" onClick={() => setNum(n => n.slice(0, -1))} aria-label="Delete">⌫</button>}</div>
    <div className="kpgrid">{PADKEYS.map(k => <button key={k} className="kpkey" onClick={() => setNum(n => (n + k).slice(0, 20))}><b>{k}</b></button>)}</div>
    <div className="kpbar"><button className="btn kpcall" disabled={inCall || !okNum(num)} onClick={() => onCall(dd)}>Call</button><button className="btn" onClick={onClose}>Close</button></div>
    <p className="hint">Calls with your local number match. The number is added to this household so its result is kept.</p>
  </section>;
}
function NumEdit({ n, onSave, onCancel, onRemove }: { n: PosNumber; onSave: (num: string, label: string) => void; onCancel: () => void; onRemove?: () => void }) {
  const [num, setNum] = useState(n.num);
  const [label, setLabel] = useState(n.label);
  const ok = num.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length === 10;
  return <form className="ppedit2" onSubmit={e => { e.preventDefault(); if (ok) onSave(num, label); }}>
    <select value={LABELS.includes(label) ? label : 'Other'} onChange={e => setLabel(e.target.value)} aria-label="Kind of number">{LABELS.map(l => <option key={l}>{l}</option>)}</select>
    <input autoFocus value={num} onChange={e => setNum(e.target.value)} placeholder="(555) 555-5555" aria-label="Phone number" inputMode="tel" />
    <button className="btn sm primary" disabled={!ok}>Save</button>
    <button type="button" className="btn sm" onClick={onCancel}>Cancel</button>
    {onRemove && <button type="button" className="linkish danger" onClick={onRemove}>Remove</button>}
  </form>;
}
function NameEdit({ name, onSave, big }: { name: string; onSave: (v: string) => void; big?: boolean }) {
  const [on, setOn] = useState(false);
  const [v, setV] = useState(name);
  if (!on) return <span className={big ? 'posname' : 'ppname'}>{name} <button className="linkish pencil" aria-label="Edit name" title="Edit name" onClick={() => { setV(name); setOn(true); }}>✎</button></span>;
  return <input className="ppnamein" autoFocus value={v} onChange={e => setV(e.target.value)} onBlur={() => { if (v.trim() && v !== name) onSave(v); setOn(false); }}
    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(name); setOn(false); } }} aria-label="Name" />;
}

const fmt2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The policy laid out like Impact's page: banner, insured block, billing grid, plan table, comments and alerts.
 *  An associated household policy has no banner, like on Impact. */
export function PolicyCard({ p, assoc, onDial }: { p: PosPolicy; assoc?: boolean; onDial?: (num: string) => void }) {
  const ph = (num: string, which: 'home' | 'mobile') => {
    const f = fixOf(p).find(x => x.which === which);
    if (f) return <span className="posdnctext">{f.text}</span>;
    return num && onDial ? <button className="posdial" onClick={() => onDial(num)} title={`Call ${phone(num)}`}>{num}</button> : num;
  };
  const grid = (keys: readonly string[]) => keys.map(k => <Fragment key={k}><dt>{k}</dt><dd className={k === 'Stage' && /active/i.test(p.fields[k] ?? '') ? 'posactive' : ''}>{p.fields[k] ?? ''}</dd></Fragment>);
  return <div className={`poscard ${assoc ? 'assoc' : ''}`}>
    {!assoc && <div className="posban"><b>{p.name} &nbsp;{p.age} &nbsp;{p.gender}</b><span><small>Owner(s):</small><br />{p.owners || p.owner}</span></div>}
    <div className="posins">
      <div>
        <b>Insured</b>
        <div>{p.last.toUpperCase()} {p.first.toUpperCase()}</div>
        <div>{p.address}</div>
        <dl className="poskv">
          <dt>Dob</dt><dd>{p.dob}</dd><dt>Home</dt><dd>{ph(p.home, 'home')}</dd>
          <dt>Age</dt><dd>{p.age}</dd><dt>Mobile</dt><dd>{ph(p.mobile, 'mobile')}</dd>
          <dt>Gender</dt><dd>{p.gender ? p.gender[0] : ''}</dd><dt>Email</dt><dd>{p.email.toUpperCase()}</dd>
        </dl>
      </div>
      <dl className="poskv one">
        <dt>Payer</dt><dd>{p.payer}</dd><dt>Owner</dt><dd>{p.owner}</dd><dt className="gap">Beneficiary</dt><dd className="gap">{p.beneficiary}</dd>
        <dt>Spouse Dob</dt><dd>{p.spouseDob}</dd><dt>Spouse Gender</dt><dd>{p.spouseGender}</dd><dt>Spouse Name</dt><dd>{p.spouseName}</dd><dt>Language</dt><dd>{p.language}</dd>
      </dl>
    </div>
    <div className="posbody">
      <dl className="posgrid">{grid(GRID_LEFT)}</dl>
      <dl className="posgrid">{grid(GRID_RIGHT)}</dl>
      {p.plans.length > 0 && <table className="posplans"><thead><tr><th>Plan</th><th>Coverage</th><th>AnnPrem</th><th>Cease</th><th>Age</th></tr></thead>
        <tbody>{p.plans.map((x, i) => <tr key={i}><td>{x.plan}</td><td>{fmt2(x.coverage)}</td><td>{fmt2(x.annPrem)}</td><td>{x.cease}</td><td>{x.age}</td></tr>)}</tbody></table>}
    </div>
    <div className="posfoot">
      <div><span className="poslbl">Comments:</span> {p.comments}</div>
      <div><span className="poslbl">Requirements:</span> {p.requirements}</div>
      {p.alerts.map((a, i) => <div key={i} className="posalert">{a}</div>)}
    </div>
  </div>;
}

function PosNotes({ c, d }: { c: Contact; d: D }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const notes = notesNewestFirst(c.notes);
  return <section className="panel posnotes">
    <form onSubmit={e => { e.preventDefault(); if (text.trim()) { d.note(c.id, text.trim()); setText(''); } }}>
      <span className="poscmt">💬 Add comments</span>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Type a comment and press Enter" aria-label={`Comment for ${c.first} ${c.last}`} />
      <button className="btn sm" disabled={!text.trim()}>Save</button>
    </form>
    <ul>{(open ? notes : notes.slice(0, 4)).map((n, i) => <li key={i}><NoteText text={n} /></li>)}</ul>
    {notes.length > 4 && <button className="linkish" onClick={() => setOpen(o => !o)}>{open ? 'Show fewer' : `Show all ${notes.length}`}</button>}
  </section>;
}

/** Paste policy text (one or many households) or pick .txt files, see what each policy will do, then save them all as one step. */
function PosImport({ d, onClose }: { d: D; onClose: () => void }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<PosImportLine[] | null>(null);
  const read = () => setPlan(planPosImport(parsePolicies(text, Date.now()), d.contacts, { now: Date.now(), nextId: newId }));
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const parts: string[] = [];
    for (const f of [...files]) parts.push(await f.text());
    setText(t => [t, ...parts].filter(Boolean).join('\n\n')); setPlan(null);
  };
  const good = plan?.filter(l => l.action !== 'skip') ?? [];
  const homes = new Set(good.map(l => l.contact?.id)).size;
  const save = () => {
    if (!plan) return;
    const { added, changed } = posImportChanges(plan);
    const events = added.length ? [{ at: Date.now(), contactId: '', list: 'POS', first: '', last: '', phone: '', kind: 'Import' as const, count: added.length, tag: '', dials: 0 }] : [];
    d.batch('POS import', { added, changed, events }, `POS: added ${added.length} household${added.length === 1 ? '' : 's'}${changed.length ? `, updated ${changed.length}` : ''}${plan.length - good.length ? `, skipped ${plan.length - good.length}` : ''}.`);
    onClose();
  };
  return <Dialog title="Import POS policies" onClose={onClose} wide="x">
    {!plan ? <>
      <p className="hint">Paste the policy text from Impact. A whole household page (with its Associated Household Policies) or many pages in a row is fine. Policies for the same household go together, and every person on them keeps their own numbers. A phone that says DO NOT CALL shows that way and can be edited later. Nothing saves until you check the list on the next step.</p>
      <textarea className="posta" value={text} onChange={e => setText(e.target.value)} placeholder="Paste policy text here" aria-label="Policy text" autoFocus />
      <div className="row2 dlfoot">
        <label className="btn">Add .txt files<input type="file" accept=".txt,text/plain" multiple hidden onChange={e => { void pick(e.target.files); e.target.value = ''; }} /></label>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!text.trim()} onClick={read}>Read policies</button></span>
      </div>
    </> : <>
      <p className="hint">{plan.length ? `Found ${plan.length} polic${plan.length === 1 ? 'y' : 'ies'} for ${homes} household${homes === 1 ? '' : 's'}. ${good.length} will save.` : 'No policies found in that text. Check that it includes the PolicyNumber line.'}</p>
      <div className="tscroll" style={{ maxHeight: 420 }}>
        <table className="rt">
          <thead><tr><th>Insured</th><th>Policy</th><th>Numbers</th><th>What happens</th></tr></thead>
          <tbody>{plan.map((l, i) => {
            const p = l.contact?.pos?.policies.find(x => x.policyNumber === l.policyNumber);
            return <tr key={i} className={l.action === 'skip' ? 'muted' : ''}>
              <td><b>{l.name}</b>{p?.age && <small className="muted"> · {p.age}</small>}</td>
              <td>{l.policyNumber}{p && <small className="muted"> · {policyLine(p)}</small>}</td>
              <td>{p ? [p.home && `Home ${phone(p.home)}`, p.mobile && `Mobile ${phone(p.mobile)}`, ...fixOf(p).map(f => `${f.which === 'home' ? 'Home' : 'Mobile'}: ${f.text}`)].filter(Boolean).join(' · ') : ''}</td>
              <td>{l.result}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="row2 dlfoot"><button className="btn" onClick={() => setPlan(null)}>Back</button>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!good.length} onClick={save}>Save {good.length}</button></span></div>
    </>}
  </Dialog>;
}

/** On the Today call panel for a POS household (power dialing): who is being called, the policies, the full page a click away. */
export function PosOnLine({ c }: { c: Contact }) {
  const [show, setShow] = useState(false);
  const pols = c.pos?.policies ?? [];
  if (!pols.length) return null;
  const p = pols[0], ppl = peopleOf(c);
  const cur = ppl.flatMap(x => x.numbers.map(n => ({ x, n }))).find(y => y.n.num && y.n.num === c.phone);
  return <div className="posline">
    <div className="row2"><span className="eyebrow">POS household{pols.length > 1 ? ` · ${pols.length} policies` : ''}</span>
      <button className="btn sm" onClick={() => setShow(s => !s)} aria-expanded={show}>{show ? 'Hide policy' : 'Show policy'}</button></div>
    {cur && <div className="sub">Calling <b>{cur.x.name}</b> · {cur.n.label}</div>}
    {pols.map(x => <div key={x.policyNumber} className="sub"><b>{x.policyNumber}</b> · {policyLine(x)}{x.fields.Paidto ? ` · paid to ${x.fields.Paidto}` : ''}</div>)}
    <div className="sub muted">{[p.beneficiary && `Beneficiary ${p.beneficiary}`, p.dob && `DOB ${p.dob}`, `${callable(c).length} number${callable(c).length === 1 ? '' : 's'} to try`].filter(Boolean).join(' · ')}</div>
    {show && pols.map(x => <PolicyCard key={x.policyNumber} p={x} assoc={x !== pols[0]} />)}
  </div>;
}

