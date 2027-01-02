'use client';
import { DncNote } from './contactActions';
import { optedOut } from '../../src/optout/optOut';
import review from './posReview.module.css';
import {useContext} from 'react';
import {usePlanBook} from '../../src/live/usePlanBook';
import {PlanReview} from './planReview';
import type {Rules} from '../../src/pos/decisions';
import { AilReference, PlanContext } from './ailReference';
// POS (George, 2026-12-21): existing policyholders handed over on Impact. Worked the way Impact Mobile works them: an
// inbox of households, and each household on its own detail page (‹ Inbox, "3 / 294", up/down to the previous or
// next household). The page holds the household's people and every number (a number the form marked DO NOT CALL shows
// as needing replacement and can be edited), big action buttons (a Call button per number, Text, Callback, Booked, Pres done,
// No show, Refused), comments, then the policy laid out like Impact with the household's other policies under
// "Associated Household Policies". Each number keeps its own last result; the next number to try moves up on its own.
// Policies come in through Import: paste the policy text (one household page or many), preview, then save.
import list from './posList.module.css';
import w from './posWorkspace.module.css';
import { Navigation, PolicyFlags, jump } from './posWorkspace';
import { PosGuide } from './posGuide';
import { usePosBrief } from '../../src/live/usePosBrief';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { tagKind, tagShort } from '../../src/rules/tags';
import { fmtPhone, digits10 } from '../../src/contacts/phones';
import { notesNewestFirst } from '../../src/rules/notes';
import { md, mdTime, sameDay } from '../../src/rules/time';
import { realPresentations } from '../../src/reports/presented';
import { realBookings } from '../../src/reports/results';
import { saleAlp } from '../../src/rules/results';
import {
  GRID_LEFT, GRID_RIGHT, isPos, parsePolicies, planPosImport, posImportChanges, policyLine, totalCoverage, peopleOf, callable, needsFixing,
  assignHouseholdNumber, fixOf, personKey, addReferral, policyHistory, planToVerify, unclassifiedPlans, isAccidentHospital, hospitalBenefits, policiesFor, lifeTotal, lifeOnPolicy, houseFacts, insuredBriefs, samePerson, relationGuess, ownerPayerOf, basePlan, riders, policyStatus, impactDate, monthlyOf, isPaidUp, yearsSince, markNumber, setNumber, addNumber, removeNumber, addPerson, renamePerson, allNumbers, type PosImportLine, type PosPolicy, type PosNumResult, type PosNumber,
} from '../../src/pos/policy';
import { Dialog, TZ, NoteText, localTime, fmtSecs } from './shared';
import { dialBlock, dncFromLog, isStopped, movedPolicies } from '../../src/pos/policy';
import { planImport } from '../../src/contacts/importer';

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

export function PosPage({ d, api, onDialDeck, canReview, canImport, openFirst, onOpened, dnc, checkDnc, agentName = '' }: {
  /** said in the phone script */ agentName?: string;
  /** numbers on Do Not Call in the contact library, when this person can see it */ dnc?: string[];
  /** asks the server which of these numbers are on Do Not Call for anyone on the team; throws when it can't tell */ checkDnc?: (nums: string[]) => Promise<string[]>;
  d: D; api: PosCallApi; onDialDeck: () => void; canImport: boolean; canReview?:boolean;
  /** open this household (from Contacts) */ openFirst?: string | null; onOpened?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<Sort>('work');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const all = useMemo(() => d.contacts.filter(isPos), [d.contacts]);
  const [reviewCodes,setReviewCodes]=useState(false);
  const registry=usePlanBook(),{rules}=registry;
  const impacts=useMemo(()=>{
    const codes=new Map<string,{policies:Set<string>;amount:number}>();
    for(const c of all){
      for(const p of policyHistory(c.pos?.policies??[],d.now).inForce){
        for(const code of unclassifiedPlans([p])){
          const x=codes.get(code)??{policies:new Set<string>(),amount:0};
          if(x.policies.has(p.policyNumber))continue;
          x.policies.add(p.policyNumber);
          for(const line of p.plans)if(line.plan.trim().toUpperCase()===code)x.amount+=line.coverage;
          codes.set(code,x);
        }
      }
    }
    return [...codes].sort(([a,x],[b,y])=>y.policies.size-x.policies.size||a.localeCompare(b));
  },[all,d.now]);
  const excluded=impacts.filter(([code])=>!rules.has(code));
  const posIds = useMemo(() => new Set(all.map(c => c.id)), [all]);
  const leftToDial = all.filter(c => callable(c).length && !(c.lastDialed != null && sameDay(c.lastDialed, d.now, TZ))).length;
  const strip = <PosStrip d={d} ids={posIds} left={leftToDial} />;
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
  const [view, setView0] = useState<'page' | 'list' | null>(null);
  useEffect(() => { try { setView0(localStorage.getItem('dispatch-pos-view') === 'list' ? 'list' : 'page'); } catch { setView0('page'); } }, []);
  const setView = (v: 'page' | 'list') => { setView0(v); try { localStorage.setItem('dispatch-pos-view', v); } catch { /* no storage */ } };
  useEffect(() => { if (openFirst && d.byId.get(openFirst)) { openHouse(openFirst); onOpened?.(); } }, [openFirst]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!openFirst && view === 'page' && !openId && rows.length && !q) openHouse(rows[0].id); }, [view, openId, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = openId ? d.byId.get(openId) : undefined;

  const warning=registry.error?<div role="alert">{registry.error} <button className="btn" onClick={registry.refresh}>Retry</button></div>:null;
  if(!registry.ready&&!registry.error)return <p role="status">Loading coverage decisions…</p>;
  if (cur) {
    const i = order.indexOf(cur.id);
    return <PlanContext.Provider value={rules}>{warning}
      <section className={`hero poshero2 ${w.strip}`}>{strip}</section>
      <Household key={cur.id} agentName={agentName} c={cur} d={d} pos={i} total={order.length} api={api}
        onBack={() => { setView('list'); setOpenId(null); }} onGo={step => { const id = order[i + step]; if (id) setOpenId(id); }}
        extra={canImport ? <button className="btn" onClick={() => setImporting(true)}>Import policies</button> : null} />
      {importing && <PosImport d={d} dnc={dnc} check={checkDnc} onClose={() => setImporting(false)} />}
    </PlanContext.Provider>;
  }
  return (
    <PlanContext.Provider value={rules}>{warning}<main className={list.inbox}>
      <header className={list.header}>
        <div><div className="eyebrow">Policy servicing · Impact</div><h1>POS households</h1></div>
        <div className={list.actions}>
          {canReview&&<button className="btn" onClick={()=>setReviewCodes(true)}>Review codes ({excluded.length})</button>}
          {canImport && <button className="btn" onClick={() => setImporting(true)}>Import policies</button>}
          <button className="btn" disabled={!all.some(hasNum)} onClick={onDialDeck} title="Switch to your POS households in Today">Power dial in Today</button>
          <button className="btn primary" disabled={!rows.length} onClick={() => { setView('page'); openHouse(rows[0].id); }}>Page view →</button>
        </div>
      </header>
      {strip}
      {canReview&&reviewCodes&&<Dialog title="Review codes" wide onClose={()=>setReviewCodes(false)}>
        <PlanReview registry={registry} impacts={impacts} close={()=>setReviewCodes(false)}/>
      </Dialog>}
      <section className={list.panel} aria-label="POS household list">
        <div className={list.views} role="group" aria-label="Quick filters">
          {([['all','All households'],['fresh','Not called'],['booked','Follow-up'],['noanswer','No answer'],['fix','Numbers to fix']] as const).map(([id,label])=>
            <button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label} <span>{counts[id]}</span></button>)}
        </div>
        <div className={list.toolbar}>
          <input type="search" placeholder="Search name, ZIP, policy # or phone" value={q} onChange={e=>setQ(e.target.value)} aria-label="Search POS" />
          <label>Activity<select value={tab} onChange={e=>setTab(e.target.value as Tab)}>{TABS.map(([t,l])=><option key={t} value={t}>{l} ({counts[t]})</option>)}</select></label>
          <label>Sort by<select value={sort} onChange={e=>setSort(e.target.value as Sort)}>
            <option value="work">Who to call first</option><option value="newest">Assign date, newest first</option><option value="name">Name</option><option value="city">City</option>
          </select></label>
          <div role="status">{rows.length} of {all.length}{(q||tab!=='all')&&<button type="button" onClick={()=>{setQ('');setTab('all')}}>Clear filters</button>}</div>
        </div>
        {!all.length ? <div className="empty posempty">
          <b>No POS households yet.</b>
          <p>{canImport ? 'Import policy text from Impact to review your first batch.' : 'Your POS households will appear here once imported.'}</p>
        </div> : !rows.length ? <div className="empty posempty"><b>No matching households</b><p>Adjust your search or clear the filters.</p></div> :
          <div className={list.scroll}>
            <table className={list.table} aria-label="Policy servicing households">
              <thead><tr><th>Household</th><th>Policies &amp; people</th><th>Coverage &amp; premium</th><th>Activity &amp; numbers</th><th>Latest note</th></tr></thead>
              <tbody>{rows.map(c=>{
                const policies=c.pos?.policies??[], f=houseFacts(c,d.now,rules), history=policyHistory(policies,d.now);
                const people=peopleOf(c), briefs=insuredBriefs(c,d.now,rules);
                const activeInsured=briefs.filter(b=>b.active>0);
                const unique=(names:string[])=>names.filter((name,i)=>names.findIndex(other=>samePerson(name,other))===i);
                const owners=unique(briefs.flatMap(b=>b.owners)), payers=unique(briefs.flatMap(b=>b.payers));
                const partialPayer=history.inForce.some(p=>!p.payer?.trim());
                const sameRoles=!partialPayer&&owners.length===1 && payers.length===1 && owners.every(o=>payers.some(p=>samePerson(p,o)));
                const wl=briefs.reduce((s,b)=>s+b.wl,0), term=briefs.reduce((s,b)=>s+b.term,0), acc=briefs.reduce((s,b)=>s+b.acc,0);
                const otherAccident=briefs.reduce((s,b)=>s+(b.otherAccident??0),0);
                const adAndD=briefs.reduce((s,b)=>s+(b.adAndD??0),0), adb=briefs.reduce((s,b)=>s+(b.adb??0),0);
                const kind=tagKind(c.tag);
                const missing=!hasNum(c)&&kind==='none'&&!c.dials;
                const unknown=unclassifiedPlans(history.inForce,rules);
                const accent=missing?list.warn:kind==='callback'?list.callback:kind==='scheduled'?list.appointment:kind==='none'&&!c.dials?list.untouched:'';
                const nums=people.flatMap(p=>p.numbers), fresh=callable(c).filter(x=>!x.n.last).length;
                const total=nums.filter(n=>n.num).length, fix=nums.length-total;
                const next=c.callAt&&isOpen(c)?mdTime(c.callAt,TZ):'';
                const pending=policies.filter(p=>policyStatus(p)==='Pending').length;
                const flags=[pending&&pending+' pending',history.lapsed&&history.lapsed+' lapsed',history.declines.length&&history.declines.length+' declined'].filter(Boolean);
                const recent=nums.filter(n=>n.last).sort((a,b)=>b.last!.at-a.last!.at)[0]?.last;
                const activity=!c.tag&&recent&&c.lastDialed===recent.at?RES_LABEL[recent.result]:lastActivity(c);
                const note=f.lastNote.replace(/^\d{1,2}\/\d{1,2}:\s*/,'');
                return <tr key={c.id} onClick={()=>openHouse(c.id)}>
                  <td>
                    <button type="button" className={list.name}>{c.first} {c.last}</button>
                    <small>{[f.age&&'Age '+f.age,f.place].filter(Boolean).join(' · ')}</small>
                    {history.oldestIssue&&<small>Since {new Date(history.oldestIssue).getFullYear()} · {history.oldestYears} yr{history.oldestYears===1?'':'s'}</small>}
                  </td>
                  <td>
                    <strong>{history.inForce.length} of {f.policies} active{activeInsured.length>0?' · '+activeInsured.length+' insured':''}</strong>
                    {activeInsured.length>1&&<small>Insured · {activeInsured.map(b=>b.name).join(', ')}</small>}
                    {!!owners.length&&<small>{sameRoles?'Owner & payer':'Owner'} · {owners.join(', ')}</small>}
                    {!sameRoles&&!!payers.length&&<small className={list.payer}>{partialPayer?'Payer on some policies':'Payer'} · {payers.join(', ')}</small>}
                    {!!flags.length&&<small className={list.warn}>{flags.join(' · ')}</small>}
                  </td>
                  <td><span className={list.mobile}>Coverage &amp; premium</span>
                    {wl>0&&<strong className={list.amount}>{money(wl)} <span>whole life</span></strong>}
                    {term>0&&<strong className={list.amount}>{money(term)} <span>term</span></strong>}
                    {!!adAndD&&<small className={list.accident}>AD&amp;D {money(adAndD)}</small>}
                    {!!adb&&<small className={list.accident}>ADB rider {money(adb)}</small>}
                    {otherAccident>0&&<small className={list.accident}>Accidental {money(otherAccident)}</small>}
                    {hospitalBenefits(history.inForce).map((h,i)=><small key={i}>Accident hospital {money(h.perDay)}/day · not in totals</small>)}
                    {!!unknown.length&&<small className={list.warn}>Excluded · verify {unknown.map(planToVerify).join(', ')}</small>}
                    {!unknown.length&&!wl&&!term&&!acc&&!hospitalBenefits(history.inForce).length&&<small>No active amount</small>}
                    <small className={list.premium}>{f.monthly?pct(f.monthly)+'/mo':'No premium shown'}</small>
                  </td>
                  <td>
                    <strong className={accent?list.badge+' '+accent:undefined}>{missing?'Needs a number':kind==='scheduled'?'Appointment':activity||'Not called'}</strong>
                    {next&&<small className={list.scheduled}>{next}</small>}
                    <small>{c.dials} dial{c.dials===1?'':'s'}{c.lastDialed?' · '+mdTime(c.lastDialed,TZ):''}</small>
                    <small>{total} number{total===1?'':'s'}{fresh?' · '+fresh+' untried':''}{fix>0&&<span className={list.warn}> · {fix} to fix</span>}</small>
                  </td>
                  <td><span className={list.mobile}>Latest note</span><span className={list.note} title={f.lastNote}>{note||'—'}</span><span aria-hidden="true" className={list.arrow}>›</span></td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      </section>
      {importing && <PosImport d={d} dnc={dnc} check={checkDnc} onClose={() => setImporting(false)} />}
    </main></PlanContext.Provider>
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

/** What the household page asks of Dispatch: call a number, end the call, a result key, sale/presentation forms, a text. */
export interface PosCallApi {
  onCallNumber: (c: Contact, numId: string) => void;
  /** this household's call, when one is on */ call: { id: string; at: number; num?: string } | null;
  inCall: boolean;
  onEnd: (c: Contact) => void;
  onResult: (c: Contact, key: PosKey, o: { when: string; email: string; note: string }) => void;
  onAction: (c: Contact, a: PosAction) => void;
}
export type PosKey = 'noanswer' | 'voicemail' | 'callback' | 'notint' | 'bad' | 'appt' | 'hungup' | 'dnc';
const KEYS: [PosKey | 'sold' | 'presented', string, string][] = [
  ['noanswer', '1', 'No answer'], ['voicemail', '2', 'Voicemail'], ['callback', '3', 'Callback'],
  ['appt', '4', 'Appointment'], ['sold', '5', 'Sold'], ['presented', '6', 'Presented, no sale'],
  ['notint', '7', 'Not interested'], ['bad', '8', 'Wrong number'], ['hungup', '9', 'Hung up'],
];
const pct = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One household on its own page, worked the Dispatch way (George, 2026-12-21): the household and its policies on the
 *  left, a dialer for every number in the household on the right, with Today's result keys plus Sold. */
function Household({ c, d, pos, total, api, onBack, onGo, extra, agentName }: {
  agentName: string; c: Contact; d: D; pos: number; total: number; api: PosCallApi; onBack: () => void; onGo: (step: number) => void; extra?: ReactNode;
}) {
  const rules=useContext(PlanContext);
  const pols = c.pos?.policies ?? [];
  const main = pols.find(p => !p.assocOf) ?? pols[0];
  const ordered = main ? [main, ...pols.filter(p => p !== main)] : pols;
  const f = {...houseFacts(c, d.now,rules),...policyHistory(pols,d.now)};
  // the main policy's insured comes first and is marked as the one to focus on (George 12/21 9:44 PM)
  const pal = 'sage';   // George picked Sage + cream as the team default (12/21 10:05 PM); navy/butter kept in CSS
  const briefs0 = insuredBriefs(c, d.now,rules).map(b=>({...b,...policyHistory(policiesFor(ordered,b.name),d.now)}));
  const mainName = main ? (main.name || `${main.last}, ${main.first}`) : '';
  const mainIdx = Math.max(0, briefs0.findIndex(b => mainName && samePerson(b.name, mainName)));
  const briefs = briefs0.length ? [briefs0[mainIdx], ...briefs0.filter((_, i) => i !== mainIdx)] : briefs0;
  const primary=briefs.find(b=>personKey(b.name)===personKey(c.first+' '+c.last)) ?? briefs.find(b=>samePerson(b.name,c.first+' '+c.last));
  const others=briefs.filter(b=>b!==primary);
  const unknown=unclassifiedPlans(f.inForce,rules);
  const [person,filter]=useState('');
  const [folded,fold]=useState<Set<string>>(()=>new Set());
  const [drawer,setDrawer]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=root.current,nav=el?.querySelector<HTMLElement>('#pos-nav');
    if(!el||!nav||typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(()=>el.style.setProperty('--dock',nav.offsetHeight+6+'px'));
    observer.observe(nav);return ()=>observer.disconnect();
  },[]);
  const displayed=policiesFor(ordered,person);
  const latest=c.tag?lastActivity(c):'';
  const activeCall=api.call?.id===c.id;
  useEffect(()=>{if(activeCall)setDrawer(true)},[activeCall]);
  function focusPolicy(name:string,policy?:PosPolicy){
    filter(name);
    fold(new Set(policy?ordered.filter(x=>x!==policy).map(p=>p.policyNumber):[]));
    requestAnimationFrame(()=>{jump('Policies');if(policy)document.getElementById('policy-'+policy.policyNumber)?.scrollIntoView({block:'start'})});
  }
  // keyboard: up/down (or K/J) move between households, Esc to the list, when not typing
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.modal-bg,dialog[open]')) return;
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); onGo(1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); onGo(-1); }
      else if (e.key === 'Escape') {if(drawer&&matchMedia('(max-width:1100px)').matches)setDrawer(false);else onBack();}
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onGo, onBack,drawer]);
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [c.id]);
  const addr = main ? `${main.street}, ${main.city}, ${main.state} ${main.zip}` : `${c.city}, ${c.state}`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
  return <div ref={root} className={`posdetail pal-${pal} ${w.root}`}>
    <div className={w.dock} id="pos-nav">
    <div className="posnav">
      <button className="btn" onClick={onBack} title="See every household in a list (Esc)"><Ic d={IC.back} /> List view</button>
      <b>{pos >= 0 ? `Household ${pos + 1} of ${total}` : ''}</b>
      <span className={w.identity}>{c.first} {c.last}</span>
      <button className={w.mobile} aria-expanded={drawer} aria-controls="pos-line" onClick={()=>setDrawer(!drawer)}>{drawer?'Close':activeCall?'On call':'Dialer'}</button>
      <span className="posnavr">
        {extra}
        <button className="btn sq" disabled={pos <= 0} onClick={() => onGo(-1)} title="Previous household (↑)" aria-label="Previous household"><Ic d={IC.up} /></button>
        <button className="btn sq" disabled={pos < 0 || pos >= total - 1} onClick={() => onGo(1)} title="Next household (↓)" aria-label="Next household"><Ic d={IC.down} /></button>
      </span>
    </div>
    <Navigation close={()=>setDrawer(false)}/>
    </div>
    <div className="posgrid2" data-drawer={drawer}>
      <div className="posmain">
        <section id="pos-Overview" tabIndex={-1} className="panel poshero">
          <div className="phtop">
            <div>
              <div className="eyebrow">POS household · {f.policies} polic{f.policies === 1 ? 'y' : 'ies'}{f.lapsed+f.declines.length>0 && <button className={w.alert} onClick={()=>focusPolicy('')}>{f.lapsed+f.declines.length} inactive · View policies</button>}</div>
              <h2 className="serif name">{c.first} {c.last}</h2>
              <div className="sub muted">{[f.place, main?.language].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="phstats">
              <div><span>Whole life</span><b>{primary?.wl ? money(primary.wl) : '—'}</b></div>
              {!!primary?.adb && <div><span>ADB rider</span><b className={w.accTotal}>{money(primary.adb)}</b></div>}
              {!!primary?.adAndD && <div><span>AD&amp;D</span><b className={w.accTotal}>{money(primary.adAndD)}</b></div>}
              {!!primary?.otherAccident && <div><span>Other accidental</span><b>{money(primary.otherAccident)}</b></div>}
              {!!primary?.term && <div><span>Term</span><b>{money(primary.term)}</b></div>}
              <div><span>Premium</span><b>{primary?.monthly ? pct(primary.monthly)+'/mo' : '—'}</b></div>
              <div><span>Client since</span><b>{f.oldestIssue ? new Date(f.oldestIssue).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) : '—'}</b>{f.oldestYears != null && <small>{f.oldestYears} yr{f.oldestYears === 1 ? '' : 's'}</small>}</div>
              <div><span>Dials</span><b>{c.dials}</b>{c.lastDialed ? <small>last {md(c.lastDialed, TZ)}</small> : null}</div>
            </div>
          </div>
          {briefs.length>1&&<div className="phmulti"><b>{briefs.length} people with policy records in this household</b> · review every policy</div>}
          {others.map(b=><div className={w.primaryTotal} key={b.name}><strong>{b.name}</strong> · {[
            b.wl && money(b.wl)+' whole life', b.adb && money(b.adb)+' ADB rider', b.adAndD && money(b.adAndD)+' AD&D', b.otherAccident && money(b.otherAccident)+' other accidental', b.term && money(b.term)+' term',
            b.active ? b.active+' active '+(b.active===1?'policy':'policies') : 'No active policies'
          ].filter(Boolean).join(' · ')}</div>)}
          {hospitalBenefits(f.inForce).map((h,i)=><div key={'h'+i} className="phmulti">Accident hospital {h.plan}: {money(h.perDay)}/day · excluded from life coverage. AD&amp;D is shown separately.</div>)}
          {!!unknown.length&&<div className="phmulti">Excluded from coverage totals · verify {unknown.map((code,i)=><Fragment key={code}>{i>0?', ':''}<AilReference code={code}/></Fragment>)}</div>}
          {latest && <div className={w.recent}><b>{latest}</b>{c.callAt && isOpen(c) && <span>{mdTime(c.callAt,TZ)}</span>}</div>}

        </section>

        <PosGuide c={c} now={d.now} agent={agentName} main={briefs[0]?.name} />

        <section className="panel" tabIndex={-1} id="pos-Policies">
          <div className="phead"><h3>Policies</h3><small className="muted">{displayed.length} of {ordered.length} · Select a heading to fold or expand.</small></div>
          <div className={w.filters}>
            <button aria-pressed={!person} onClick={()=>filter('')}>All insured</button>
            {briefs.map(b=><button key={b.name} aria-pressed={person===b.name} onClick={()=>filter(b.name)}>{b.name}</button>)}
            <button className={w.collapse} onClick={()=>fold(new Set(displayed.every(p=>folded.has(p.policyNumber))?[]:ordered.map(p=>p.policyNumber)))}>{displayed.every(p=>folded.has(p.policyNumber))?'Expand all':'Collapse all'}</button>
          </div>
          {!displayed.length&&<p>No matching policies. Select All insured to review the household.</p>}
          <div className="pcards">{displayed.map((p, i) => <Fragment key={p.policyNumber}>
            {i === 1 && !person && <div className="pcassoc">Associated Household Policies</div>}
            <PolicySummary open={!folded.has(p.policyNumber)} toggle={()=>fold(prev=>{const next=new Set(prev);if(next.has(p.policyNumber))next.delete(p.policyNumber);else next.add(p.policyNumber);return next})} p={p} isMain={p === main} onDial={api.inCall ? undefined : num => callNum(c, num, api, d.say)} />
          </Fragment>)}</div>
        </section>

        <section className="panel" tabIndex={-1} id="pos-Brief">
          <div className="phead"><h3>Brief by insured</h3></div>
          <div className="briefs">{briefs.map((b, i) => <div key={b.name} className={`brief ${i === 0 && briefs.length > 1 ? 'main' : ''}`}>
            <div className="brtop"><b>{b.name}{i === 0 && briefs.length > 1 ? <span className="brmain">Main policy</span> : null}{(() => { const manual=peopleOf(c).find(pp=>samePerson(pp.name,b.name))?.relationship; if(manual)return <span className="brrel">{manual}</span>; const r = i > 0 ? relationGuess(briefs[0], b) : ''; return r ? <span className="brrel" title={`Best guess from ages, gender and who owns, pays and is beneficiary on each policy. Check the policy.`}>{r} of {briefs[0].name.split(' ')[0]}?</span> : null; })()}</b><span className="muted">{[b.age && `Age ${b.age}`, b.dob && `DOB ${b.dob}`].filter(Boolean).join(' · ')}</span></div>
            {b.declines.length>0 && <button type="button" className={w.declined}
              aria-label={'Previously declined · View '+b.name+' policy history'}
              onClick={()=>focusPolicy(b.name,b.declines.length===1?b.declines[0]:undefined)}>
              Previously declined{b.declines.length>1?' ('+b.declines.length+')':''} <span aria-hidden="true">→</span>
            </button>}
            {b.active>0&&<div className={w.totals}>
              <div><span>Total life coverage</span><strong>{lifeTotal(b)?money(lifeTotal(b)):'—'}</strong></div>
              <div><span>Monthly premium</span><strong>{b.monthly?pct(b.monthly):'—'}</strong></div>
            </div>}
            <div className="brwho"><span><small>Owner</small> {b.owners.join(', ') || '—'}</span><span><small>Payer</small> {b.payers.join(', ') || '—'}</span></div>
            <div className={w.bene}><small>Beneficiary on file</small> {b.benes.join(' · ')||'Not listed'}</div>
            {b.active>0&&<div className="brnums">
              <div><span>Whole life</span><b>{b.wl ? money(b.wl) : '—'}</b></div>
              <div><span>Term</span><b>{b.term ? money(b.term) : '—'}</b></div>
              {!!b.adAndD&&<div><span>AD&amp;D</span><b>{money(b.adAndD)}</b></div>}
              {!!b.adb&&<div><span>ADB rider</span><b>{money(b.adb)}</b></div>}
              {(!b.acc || !!b.otherAccident)&&<div><span>Accidental</span><b>{b.otherAccident ? money(b.otherAccident) : '—'}</b></div>}
            </div>}
            <div className="brfoot muted">{b.active} active polic{b.active === 1 ? 'y' : 'ies'}{b.pending ? ` · ${b.pending} pending` : ''}{b.lapsed ? ` · ${b.lapsed} lapsed` : ''}{b.declined ? ` · ${b.declined} declined` : ''}{b.since ? ` · client since ${new Date(b.since).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })}` : ''}</div>
            {b.inForce.length>0&&<details className={w.billing}>
              <summary>Review billing · {b.inForce.length} in force</summary>
              <p>Check payment dates against Impact. Accidental coverage is separate from the life total.</p>
              {b.inForce.map(p=><button type="button" key={p.policyNumber} onClick={()=>focusPolicy(b.name,p)}>
                <strong>{p===main?'Main · ':''}#{p.policyNumber} · {p.fields.IssueDate||'Issue date unavailable'} →</strong>
                <span>{policyBreakdown(p,rules)} · {isPaidUp(p)?'Paid up · no premium due':monthlyOf(p)?pct(monthlyOf(p))+'/mo':'Premium unavailable'}</span>
                <span>Paid to {p.fields.Paidto||'—'} · {p.fields.BillingMode||'Billing mode unavailable'}{p.fields.DueDay?' · Due day '+p.fields.DueDay:''}</span>
                {p.fields.LoanValue&&<span>Loan value · {p.fields.LoanValue}</span>}
              </button>)}
            </details>}
            <button className={w.link} onClick={()=>focusPolicy(b.name)}>View policies for {b.name.split(' ')[0]} →</button>
          </div>)}</div>
        </section>
        <PosAiBrief c={c} />

        <section className="panel" tabIndex={-1} id="pos-Household">
          <div className="phead"><h3>Household</h3><small className="muted">Everyone on the policies and their family, with their numbers. Fix DO NOT CALL numbers here.</small></div>
          <PeoplePanel c={c} d={d} />
        </section>

        <PosNotes c={c} d={d} />
        <ServicePanel key={c.id} c={c} d={d} />
      </div>
      <PosLine c={c} d={d} api={api} lastNote={f.lastNote} close={()=>setDrawer(false)}/>
    </div>
  </div>;
}

/** The AI policy brief: codes decoded from Spotter's AIL material, a snapshot, what to offer, and a plan for the call. */
function PosAiBrief({ c }: { c: Contact }) {
  const { b, busy, err, make } = usePosBrief(c,useContext(PlanContext));
  const [open, setOpen] = useState(true);
  return <section id="pos-AI" tabIndex={-1} className="panel posai">
    <div className="phead"><h3>AI policy brief</h3><small className="muted">Check against the policy before discussing coverage.</small>
      <span className="posaibtns">{b && <button className="linkish" onClick={() => setOpen(o => !o)}>{open ? 'Fold' : 'Show'}</button>}
        <button className="btn sm" disabled={busy} onClick={make}>{busy ? 'Reading the policies…' : b ? 'Write it again' : 'Write the brief'}</button></span></div>
    {err && <p className="hint posbad">{err}</p>}
    {!b && !busy && !err && <p className="hint">Decodes the codes on these policies (RATED, PERM TABL, POL MD, AP1GO and the rest), sums up what the household has, and lays out a plan for adding coverage.</p>}
    {busy && !b && <p className="hint">Reading the policies and Spotter&rsquo;s guides. This takes about 15 seconds.</p>}
    {b && open && <div className="aibody">
      {b.snapshot.length > 0 && <div className="aisec"><h4>Coverage overview</h4><ul>{b.snapshot.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {b.opportunities.length > 0 && <div className="aisec opp"><h4>Opportunities</h4><ul>{b.opportunities.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {b.plan.length > 0 && <div className="aisec plan"><h4>Plan for the call</h4><ol>{b.plan.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {b.watch.length > 0 && <div className="aisec watch"><h4>Service considerations</h4><ul>{b.watch.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {b.codes.length > 0 && <div className="aisec codes"><h4>What the codes mean</h4><dl>{b.codes.map((x, i) => <Fragment key={i}><dt>{x.code}</dt><dd>{x.meaning}</dd></Fragment>)}</dl></div>}
      {b.sources.length > 0 && <div className="aisrc muted">Sources: {b.sources.map(s => `[${s.n}] ${s.title}`).join(' · ')}</div>}
    </div>}
  </section>;
}

/** Call any number: one already on the household keeps its history; a new one is added to the insured first. */
function callNum(c: Contact, raw: string, api: PosCallApi, say: D['say']) {
  const num = digits10(raw);
  if (num.length !== 10) return;
  const why = dialBlock(c, num);
  if (why) { say(`${phone(num)} ${why}. Not dialed.`, 'warn'); return; }
  const have = allNumbers(c).find(x => x.n.num === num);
  if (have) { api.onCallNumber(c, have.n.id); return; }
  const who = peopleOf(c).find(p => p.roles.includes('Insured')) ?? peopleOf(c)[0];
  if (!who) return;
  const c2 = addNumber(c, who.id, num, 'Other');
  const added = allNumbers(c2).find(x => x.n.num === num);
  if (added) api.onCallNumber(c2, added.n.id);
}

/** A policy in Impact's own layout (George, 12/21 9:27 PM: keep the policy layout, add a Dispatch touch): a slim Dispatch bar
 *  on top (plan, number, status, coverage, premium; click to fold), then the policy exactly as Impact lays it out. */
function PolicySummary({ p, isMain, onDial,open,toggle }: { open:boolean; toggle:()=>void; p: PosPolicy; isMain: boolean; onDial?: (num: string) => void }) {
  const b = basePlan(p), st = policyStatus(p);
  const issued = impactDate(p.fields.IssueDate);
  const tone = st === 'Lapsed' || st === 'Declined' ? 'bad' : st === 'Pending' || st === 'Withdrawn' ? 'warn' : 'good';
  const yrs = issued ? yearsSince(issued, Date.now()) : null;
  return <div id={'policy-'+p.policyNumber} className={`pcard ${tone} ${open ? 'open' : ''}`}>
    <button className="pcbar" onClick={toggle} aria-expanded={open}>
      <span className="pcbarl"><b>{b?.plan ?? 'Policy'}</b> <span className="muted">#{p.policyNumber}</span>{isMain ? <span className="pcmain">Main</span> : null}
        <span className="pcwho">{titleCase(`${p.first} ${p.last}`)}{p.age ? `, ${p.age}` : ''}</span></span>
      <span className="pcbarr">
        <span><small>Coverage</small> {b ? money(b.coverage)+(isAccidentHospital(b.plan)?'/day':'') : '—'}</span>
        <span><small>Premium</small> {isPaidUp(p) ? 'Paid up' : monthlyOf(p) ? `${pct(monthlyOf(p))}/mo` : '—'}</span>
        {yrs != null && <span><small>Issued</small> {p.fields.IssueDate}{` · ${yrs} yrs`}</span>}
        <span className={`pcst ${tone}`}>{st}</span>
        <span className="pcchev" aria-hidden>{open ? '▾' : '▸'}</span>
      </span>
    </button>
    <PolicyFlags policy={p} />
    {open && <PolicyCard compact p={p} assoc={!isMain} onDial={onDial} />}
  </div>;
}
function policyBreakdown(p:PosPolicy,rules:Rules){
  const b=insuredBriefs({pos:{policies:[p]}} as Contact,Date.now(),rules)[0];
  return [b.wl&&money(b.wl)+' whole life',b.term&&money(b.term)+' term',b.adb&&money(b.adb)+' ADB rider',b.adAndD&&money(b.adAndD)+' AD&D',b.otherAccident&&money(b.otherAccident)+' other accidental'].filter(Boolean).join(' · ') || 'See plan details';
}
const money2s = (v: string | undefined) => { const n = parseFloat((v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

/** The dialer for a household: every number with its own Call, Dial all (back to back), dialpad, result keys plus Sold. */
function PosLine({ c, d, api,lastNote,close }: { lastNote:string;close:()=>void;c: Contact; d: D; api: PosCallApi }) {
  const people = peopleOf(c);
  // owners and payers first: they make the decision (George 12/21 9:38 PM: reach the payer and owner if you can)
  const op = new Map(people.map(pp => [pp.id, ownerPayerOf(c, pp.name, 'recorded')]));
  const priority = new Map(people.map(pp => [pp.id, ownerPayerOf(c, pp.name)]));
  const weight = (id: string) => { const r = priority.get(id); return r ? (r.owner ? 2 : 0) + (r.payer ? 1 : 0) : 0; };
  const nums = people.flatMap(pp => pp.numbers.filter(n => n.num).map(n => ({ pp, n }))).sort((a, b) => weight(b.pp.id) - weight(a.pp.id));
  // the heading names only roles Impact recorded; call order (weight) still assumes the insured owns an unowned policy
  const deciders = people.filter(pp => { const r = op.get(pp.id); return !!r && (r.owner > 0 || r.payer > 0); });
  const next = callable(c)[0];
  const cur = c.pos?.current;
  const onCall = api.call?.id === c.id;
  const [pending, setPending] = useState<'callback' | 'appt' | null>(null);
  const [when, setWhen] = useState(''), [email, setEmail] = useState(''), [note, setNote] = useState('');
  const [pad, setPad] = useState(false);
  const [round, setRound] = useState<string[] | null>(null);   // Dial all: numbers already called this round
  const [assign,setAssign]=useState('');
  const latest = useRef({c,api}); latest.current = {c,api};
  const queued = useRef<number | null>(null);
  function cancelQueued(){
    if (queued.current!==null) window.clearTimeout(queued.current);
    queued.current=null;
  }
  // A queued next number belongs to this household and this round only.
  useEffect(()=>()=>cancelQueued(),[c.id]);
  const manualCall=(id:string)=>{
    if(api.inCall)return;
    cancelQueued();
    setRound(null);
    api.onCallNumber(c,id);
  };
  const [, tick] = useState(0);
  useEffect(() => { if (!onCall) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [onCall]);
  useEffect(() => { setPending(null); setWhen(''); setEmail(''); setNote(''); setRound(null); setPad(false); }, [c.id]);
  const whenRef = useRef<HTMLInputElement>(null);
  const curNum = nums.find(x => x.n.id === cur);
  const dialAll = () => { const first = callable(c)[0]; if (!first || api.inCall) return; cancelQueued(); setRound([first.n.id]); api.onCallNumber(c, first.n.id); };
  const press = (k: PosKey | 'sold' | 'presented') => {
    cancelQueued();
    if (k === 'sold' || k === 'presented') { if (onCall) api.onEnd(c); setRound(null); api.onAction(c, k); return; }
    if ((k === 'callback' || k === 'appt') && (pending!==k || !when.trim())) { if(pending!==k){setWhen('');setEmail('')} setPending(k); setTimeout(() => whenRef.current?.focus(), 0); return; }
    api.onResult(c, k, { when: k === 'callback' || k === 'appt' ? when : '', email: k === 'appt' ? email : '', note });
    setPending(null); setWhen(''); setEmail(''); setNote('');
    // Dial all: no answer, voicemail or a wrong number goes straight to the household's next number
    if (round && (k === 'noanswer' || k === 'voicemail' || k === 'bad')) {
      queued.current=window.setTimeout(() => {
        queued.current=null;
        const {c:cc,api:current}=latest.current;
        if(cc.id!==c.id || current.inCall){setRound(null);return}
        const nx = callable(cc).find(x => !round.includes(x.n.id));
        if (nx) { setRound([...round, nx.n.id]); current.onCallNumber(cc, nx.n.id); }
        else { setRound(null); d.say('Every number in the household has been called.'); }
      }, 700);
    } else setRound(null);
  };
  // keys 1-9 for results while on this page and not typing
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.modal-bg,dialog[open]')) return;
      if(e.repeat || e.defaultPrevented || !document.getElementById('pos-line')?.getClientRects().length)return;
      const k = KEYS.find(x => x[1] === e.key);
      if (k) { e.preventDefault(); press(k[0]); }
      else if (e.key.toLowerCase() === 'c' && !api.inCall && next) { e.preventDefault(); manualCall(next.n.id); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  return <aside id="pos-line" className="panel line posline2">
    <div className="lhead"><div className="eyebrow">Dial this household</div>
      <span className="muted">{localTime(c.zone, d.now)} for them</span></div>
    {onCall && <button className="callbtn live" onClick={() => api.onEnd(c)} title="Hung up? End the call here, then pick how it went">
      <span className="cb-txt"><small className="cb-lbl">On the call <b>{fmtSecs(Math.round((Date.now() - (api.call?.at ?? Date.now())) / 1000))}</b>{round ? ' · Dial all' : ''}</small>
        <span className="cb-num">{curNum ? `${curNum.pp.name.split(' ')[0]} · ${curNum.n.label} ${phone(curNum.n.num)}` : api.call?.num}</span></span>
      <span className="endcall">End</span></button>}
    {lastNote&&<button className={w.last} onClick={()=>{close();jump('Notes')}}><b>Latest note →</b><span>{lastNote}</span></button>}
    {deciders.length > 0 && <div className="pldeciders"><b>{(() => { const rs = deciders.map(pp => op.get(pp.id)!); const o = rs.some(r => r.owner), y = rs.some(r => r.payer); return o && y ? 'Owner & payer' : y ? 'Payer' : 'Owner'; })()}</b> {deciders.map(pp => { const r = op.get(pp.id)!; return `${pp.name} (${[r.owner && `owns ${r.owner}`, r.payer && `pays ${r.payer}`].filter(Boolean).join(', ')})`; }).join('; ')}{deciders.every(pp => !pp.numbers.some(n => n.num)) ? <span className="posbad"> · no number yet</span> : null}</div>}
    {assign && <NumberOwner key={c.id+assign} id={assign} c={c} d={d} close={()=>setAssign('')}/>}
    <div className="plnums">
      {optedOut(c) && <DncNote c={c} now={d.now} />}
      {nums.map(({ pp, n }) => <div key={n.id} onContextMenu={e=>{e.preventDefault();cancelQueued();setRound(null);setAssign(n.id)}} className={`plnum ${n.id === cur && onCall ? 'live' : ''} ${next?.n.id === n.id && !onCall ? 'next' : ''} ${n.last?.result === 'wrong' ? 'wrong' : ''}`}>
        <span className="plwho"><b>{pp.name}{(() => { const r = op.get(pp.id); return r && (r.owner || r.payer) ? <span className="plrole">{[r.owner && 'Owner', r.payer && 'Payer'].filter(Boolean).join(' · ')}</span> : null; })()}</b><small>{pp.relationship && pp.relationship+' · '}{n.label} · {phone(n.num)} <button className={w.changePerson} aria-label={'Assign '+phone(n.num)} title="Change person or relationship" onClick={()=>{cancelQueued();setRound(null);setAssign(n.id)}}>•••</button></small>
          {next?.n.id===n.id&&!api.inCall&&<em className={w.next}>Next in dial order</em>}
          <small className="muted">{isStopped(c, n.num) ? 'Opted out · calls blocked · ' : ''}{n.last ? `${RES_LABEL[n.last.result]} ${md(n.last.at, TZ)}` : 'Not tried'}{n.tries ? ` · ${n.tries} tr${n.tries === 1 ? 'y' : 'ies'}` : ''}</small></span>
        <button className="btn sm callbtn2" aria-label={`Call ${pp.name} · ${n.label} ${phone(n.num)}`} disabled={api.inCall || !!dialBlock(c, n.num)} onClick={() => manualCall(n.id)}><Ic d={IC.phone} /> Call</button>
      </div>)}
      {!nums.length && <p className="hint">No numbers yet. <button className="linkish" onClick={()=>{close();jump('Household')}}>Review household numbers</button></p>}
    </div>
    <div className="plbar">
      <button className="btn primary" disabled={api.inCall || !callable(c).length} onClick={dialAll} title="Calls each number in the household, one after another, when you mark No answer, Voicemail or Wrong number">Dial all {callable(c).length}</button>
      <button className={`btn ${pad ? 'on' : ''}`} aria-expanded={pad} onClick={() => setPad(p => !p)}>Dialpad</button>
      <button className="btn" disabled={!hasNum(c)} onClick={() => api.onAction(c, 'text')}>Text</button>
    </div>
    {pad && <PosDialpad inCall={api.inCall} onCall={n => callNum(c, n, api, d.say)} onClose={() => setPad(false)} />}
    <div className="keys pos">
      {KEYS.map(([k, n, label]) => <button key={k} className={`k ${k === 'appt' ? 'prime' : ''} ${k === 'sold' ? 'sold' : ''} ${pending === k ? 'armed' : ''}`} onClick={() => press(k)}>{label}<small>{n}</small></button>)}
    </div>
    {curNum && <p className="hint">The result goes on {curNum.pp.name.split(' ')[0]}&rsquo;s {curNum.n.label.toLowerCase()} {phone(curNum.n.num)}.</p>}
    {pending && <div className="fieldset">
      <label>{pending === 'appt' ? 'Appointment' : 'Callback'} time</label>
      <div className="row2"><input ref={whenRef} placeholder="e.g. fri 10am" value={when} onChange={e => setWhen(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') press(pending); if (e.key === 'Escape') setPending(null); }} />
        <button className="btn primary" onClick={() => press(pending)}>Save</button></div>
      <div className="sugg">{['tomorrow 10am', 'tomorrow 6pm', 'fri 2pm', 'mon 9am'].map(x => <button key={x} onClick={() => setWhen(x)}>{x}</button>)}</div>
      {pending === 'appt' && <><label>Email for the calendar invite <span className="opt">optional</span></label>
        <input inputMode="email" placeholder="name@example.com" value={email || c.email || ''} onChange={e => setEmail(e.target.value)} /></>}
    </div>}
    <div className="fieldset"><label>Note</label>
      <input placeholder="Updated beneficiary, 2 referrals, call back after 6" value={note} onChange={e => setNote(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && note.trim() && !pending) { d.note(c.id, note); setNote(''); } }} />
      <span className="hint">Saved with the result, or press Enter to add it now.</span></div>
    <div className="hint keyshint">Keys: 1–9 results · C call the next number · ↑ ↓ households</div>
  </aside>;
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Everyone on the household's policies with their numbers. DO NOT CALL shows as written, in red, and can be edited. */
export function PeoplePanel({ c, d }: { c: Contact; d: D }) {
  const people = peopleOf(c);
  const [assign,setAssign]=useState('');
  const [edit, setEdit] = useState<string | null>(null);      // number id being edited
  const [adding, setAdding] = useState<string | null>(null);  // person id getting a new number
  const [addOpen, setAddOpen] = useState(false);
  const save = (label: string, x: Contact, msg: string) => d.batch(label, { changed: [x] }, msg);
  const mark = (n: PosNumber, r: PosNumResult) => save('POS number', markNumber(c, n.id, r, Date.now()), `${phone(n.num)}: ${RES_LABEL[r]}.`);
  const initials = (nm: string) => nm.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return <div className="hh">
    {assign && <NumberOwner key={c.id+assign} id={assign} c={c} d={d} close={()=>setAssign('')}/>}
    <div className="hhgrid">
      {people.map(pp => <div key={pp.id} className="hhp">
        <div className="hhhead">
          <span className="hhav" aria-hidden>{initials(pp.name)}</span>
          <div className="hhname"><NameEdit name={pp.name} onSave={v => save('POS edit', renamePerson(c, pp.id, v), 'Name saved.')} />
            <div className="hhroles">{(() => { const op = ownerPayerOf(c, pp.name, 'recorded'); const rs = pp.relationship ? [pp.relationship,...pp.roles.filter(r=>!RELS.includes(r) && r!=="Household")] : [...pp.roles]; if (op.owner && !rs.includes('Owner')) rs.push('Owner'); if (op.payer && !rs.includes('Payer')) rs.push('Payer'); return rs; })().map(r => <span key={r} className={`hhrole ${r === 'Owner' || r === 'Payer' ? 'key' : ''}`}>{r}</span>)}</div></div>
        </div>
        <div className="hhnums">
          {pp.numbers.map(n => <div key={n.id} onContextMenu={e=>{if(n.num && edit!==n.id){e.preventDefault();setAssign(n.id)}}} className={`hhnum ${n.last?.result === 'wrong' ? 'wrong' : ''} ${!n.num ? 'fix' : ''}`}>
            {edit === n.id ? <NumEdit n={n} onCancel={() => setEdit(null)} onSave={(num, label) => { save('POS edit', setNumber(c, n.id, { num, label }), 'Number saved.'); setEdit(null); }}
              onRemove={() => { save('POS edit', removeNumber(c, n.id), 'Number removed.'); setEdit(null); }} /> : <>
              <span className="hhlbl">{n.label}</span>
              {!n.num ? <FixSlot n={n} onSave={num => save('POS edit', setNumber(c, n.id, { num, label: n.label }), `${n.label} number saved.`)} onRemove={() => save('POS edit', removeNumber(c, n.id), 'Removed.')} /> : <>
                <span className="hhno">{phone(n.num)}</span>
                {isStopped(c, n.num) && <span className={review.stop}>Opted out · calls blocked</span>}
                <span className={`hhst ${n.last ? n.last.result : isStopped(c, n.num) ? '' : 'new'}`}>{n.last ? `${RES_LABEL[n.last.result]} · ${md(n.last.at, TZ)}` : 'Not tried'}</span>
                <span className="hhact">
                  <select className="hhmark" value="" aria-label={`Mark ${phone(n.num)}`} onChange={e => { if (e.target.value) mark(n, e.target.value as PosNumResult); }}>
                    <option value="">Mark</option>{(Object.keys(RES_LABEL) as PosNumResult[]).map(r => <option key={r} value={r}>{RES_LABEL[r]}</option>)}</select>
                  <button className="linkish" onClick={()=>setAssign(n.id)}>Assign</button>
                  <button className="linkish" onClick={() => setEdit(n.id)}>Edit</button>
                </span>
              </>}
            </>}
          </div>)}
          {!pp.numbers.length && adding !== pp.id && <div className="hhnone">No number on file</div>}
          {adding === pp.id ? <NumEdit n={{ id: '', num: '', label: 'Mobile' }} onCancel={() => setAdding(null)} onSave={(num, label) => { save('POS edit', addNumber(c, pp.id, num, label), 'Number added.'); setAdding(null); }} />
            : <button className="linkish hhadd" onClick={() => setAdding(pp.id)}>+ Add a number</button>}
        </div>
      </div>)}
    </div>
    {addOpen ? <FamilyForm onCancel={() => setAddOpen(false)} onSave={(name, rel, num, label) => {
      let x = addPerson(c, name, rel);
      if (num) { const pp = peopleOf(x)[peopleOf(x).length - 1]; x = addNumber(x, pp.id, num, label); }
      save('POS edit', x, `${name} added to the household.`); setAddOpen(false);
    }} /> : <button className="btn sm hhfam" onClick={() => setAddOpen(true)}>+ Add a family member</button>}
  </div>;
}

const LABELS = ['Home', 'Mobile', 'Work', 'Other'];
const RELS = ['Spouse', 'Child', 'Parent', 'Sibling', 'Grandchild', 'Other family'];
const okNum = (s: string) => s.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length === 10;

/** A phone field that held words on the Impact form (like DO NOT CALL): shown as written, with a box for the right number. */
function FixSlot({ n, onSave, onRemove }: { n: PosNumber; onSave: (num: string) => void; onRemove: () => void }) {
  const [num, setNum] = useState('');
  const [open, setOpen] = useState(false);
  if (!open) return <>
    <span className={review.replace} title={`Impact: ${n.formText || 'No number'}${n.past?.length ? ` (was ${phone(n.past[n.past.length - 1].num)})` : ''}`}>{n.formText ? 'Wrong number' : 'Missing number'} · needs replacement</span>
    <span className="hhact"><button className="linkish" onClick={() => setOpen(true)}>Add replacement</button>
      <button className="linkish muted hhx" onClick={onRemove} title="Remove: nothing to put here" aria-label={`Remove the ${n.label.toLowerCase()} line`}>✕</button></span>
  </>;
  return <form className="hhfixf" onSubmit={e => { e.preventDefault(); if (okNum(num)) onSave(num); }}>
    <input autoFocus value={num} onChange={e => setNum(e.target.value)} placeholder="(555) 555-5555" aria-label={`Right ${n.label} number`} inputMode="tel"
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} />
    <button className="btn sm primary" disabled={!okNum(num)}>Save</button>
    <button type="button" className="btn sm" onClick={() => setOpen(false)}>Cancel</button>
  </form>;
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
export function PolicyCard({ p, assoc, onDial,compact=false }: { compact?:boolean; p: PosPolicy; assoc?: boolean; onDial?: (num: string) => void }) {
  const ph = (num: string, which: 'home' | 'mobile') => {
    const f = fixOf(p).find(x => x.which === which);
    if (f) return <span className="posdnctext">{f.text}</span>;
    return num && onDial ? <button className="posdial" onClick={() => onDial(num)} title={`Call ${phone(num)}`}>{num}</button> : num;
  };
  const [showBlanks,setBlanks]=useState(true);
  const empty=(key:string)=>!String(p.fields[key]??'').trim();
  const missing=[...GRID_LEFT,...GRID_RIGHT].filter(empty).length;
  const grid = (keys: readonly string[]) => keys.filter(k=>!compact||showBlanks||!empty(k)).map(k => <Fragment key={k}><dt title={k}>{compact?k.replace(/([a-z])([A-Z])/g,'$1 $2').replace('Paidto','Paid to').replace('Bill Control Number','Bill Control #').replace('Affiliation Name','Affiliation'):k}</dt><dd className={(k === 'Stage' || k === 'StatusCode') && /laps|declin|terminat|surrend/i.test(p.fields[k] ?? '') ? 'poslapsed' : k === 'Stage' && /active/i.test(p.fields[k] ?? '') ? 'posactive' : ''}>{p.fields[k] ?? ''}</dd></Fragment>);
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
    {compact&&<div className={w.fields}><b>Billing &amp; policy details</b>{missing>0&&<button aria-expanded={showBlanks} onClick={()=>setBlanks(!showBlanks)}>{showBlanks?'Hide':'Show'} {missing} empty fields</button>}</div>}
    <div className="posbody" data-aligned={compact&&showBlanks}>
      <dl className="posgrid">{grid(GRID_LEFT)}</dl>
      <dl className="posgrid">{grid(GRID_RIGHT)}</dl>
      {p.plans.length > 0 && <div className={w.tableWrap}><table className="posplans"><thead><tr><th>Plan</th><th>Coverage</th><th>{compact?'Ann. prem.':'AnnPrem'}</th><th>Cease</th><th>Age</th></tr></thead>
        <tbody>{p.plans.map((x, i) => <tr key={i}><td>{x.plan && <AilReference code={x.plan}/>}</td><td>{fmt2(x.coverage)}</td><td>{fmt2(x.annPrem)}</td><td>{x.cease}</td><td>{x.age}</td></tr>)}</tbody></table></div>}
    </div>
    <div className="posfoot">
      <div><span className="poslbl">Comments:</span> {p.comments}</div>
      {!compact && <>
        <div><span className="poslbl">Requirements:</span> {p.requirements}</div>
        {p.alerts.map((a, i) => <div key={i} className="posalert">{a}</div>)}
      </>}
    </div>
  </div>;
}

function PosNotes({ c, d }: { c: Contact; d: D }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const notes = notesNewestFirst(c.notes);
  return <section className="panel posnotes" id="pos-Notes" tabIndex={-1}>
    <form onSubmit={e => { e.preventDefault(); if (text.trim()) { d.note(c.id, text.trim()); setText(''); } }}>
      <span className="poscmt">Notes</span>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Type a comment and press Enter" aria-label={`Comment for ${c.first} ${c.last}`} />
      <button className="btn sm" disabled={!text.trim()}>Save</button>
    </form>
    <ul>{(open ? notes : notes.slice(0, 4)).map((n, i) => <li key={i}><NoteText text={n} /></li>)}</ul>
    {notes.length > 4 && <button className="linkish" onClick={() => setOpen(o => !o)}>{open ? 'Show fewer' : `Show all ${notes.length}`}</button>}
  </section>;
}

/** Paste policy text (one or many households) or pick .txt files, see what each policy will do, then save them all as one step. */
function PosImport({ d, onClose, dnc = [], check }: { d: D; onClose: () => void; dnc?: string[]; check?: (nums: string[]) => Promise<string[]> }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<PosImportLine[] | null>(null);
  const [moved, setMoved] = useState<Set<string>>(new Set());   // policies whose household changed since the preview
  const [picks, setPicks] = useState<Record<string, string>>({});   // policy number → the household chosen for it
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState('');   // why the team's Do Not Call could not be checked
  const teamDnc = useRef<string[]>([]);     // numbers in this text on Do Not Call for anyone on the team
  const planNow = (p: Record<string, string>) => planPosImport(parsePolicies(text, Date.now()), d.contacts, { now: Date.now(), nextId: newId, picks: p, dnc: [...dnc, ...teamDnc.current, ...dncFromLog(d.log, d.contacts)] });
  // checked with the server first: a number must not become callable because it is new to this agent (George, 2026-12-22)
  const read = async () => {
    setMoved(new Set()); setPicks({}); setAsked('');
    if (check) {
      setAsking(true);
      try { teamDnc.current = await check(parsePolicies(text, Date.now()).flatMap(p => [p.home, p.mobile]).filter(Boolean)); }
      catch { setAsked('Could not check Do Not Call for the team, so nothing was read. Check your connection and press Read policies again.'); return; }
      finally { setAsking(false); }
    }
    setPlan(planNow({}));
  };
  const choose = (policy: string, dest: string) => { const p = { ...picks, [policy]: dest }; setPicks(p); setPlan(planNow(p)); };
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const parts: string[] = [];
    for (const f of [...files]) parts.push(await f.text());
    setText(t => [t, ...parts].filter(Boolean).join('\n\n')); setPlan(null);
  };
  const good = plan?.filter(l => l.action !== 'skip' && l.action !== 'review') ?? [];
  const open = plan?.filter(l => l.action === 'review').length ?? 0;
  const homes = new Set(good.map(l => l.contact?.id)).size;
  const save = () => {
    if (!plan || open) return;
    // a call result or an edit since the preview is kept: plan again from the contacts as they are now
    const fresh = planNow(picks), diff = movedPolicies(plan, fresh);
    if (diff.size) { setPlan(fresh); setMoved(diff); return; }
    const { added, changed } = posImportChanges(fresh);
    const events = added.length ? [{ at: Date.now(), contactId: '', list: 'POS', first: '', last: '', phone: '', kind: 'Import' as const, count: added.length, tag: '', dials: 0 }] : [];
    d.batch('POS import', { added, changed, events }, `POS: added ${added.length} household${added.length === 1 ? '' : 's'}${changed.length ? `, updated ${changed.length}` : ''}${plan.length - good.length ? `, skipped ${plan.length - good.length}` : ''}.`);
    onClose();
  };
  return <Dialog title="Import POS policies" onClose={onClose} wide="x">
    {!plan ? <>
      <p className="hint">Paste the policy text from Impact. A whole household page (with its Associated Household Policies) or many pages in a row is fine. Policies for the same household go together, and every person on them keeps their own numbers. A phone that says DO NOT CALL was a wrong number: it shows as needing a new one. Nothing saves until you check the list on the next step.</p>
      <textarea className="posta" value={text} onChange={e => setText(e.target.value)} placeholder="Paste policy text here" aria-label="Policy text" data-impact-parser="add-v1" autoFocus />
      {asked && <p className={review.notice} role="alert">{asked}</p>}
      <div className="row2 dlfoot">
        <label className="btn">Add .txt files<input type="file" accept=".txt,text/plain" multiple hidden onChange={e => { void pick(e.target.files); e.target.value = ''; }} /></label>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!text.trim() || asking} onClick={() => void read()}>{asking ? 'Checking Do Not Call…' : 'Read policies'}</button></span>
      </div>
    </> : <>
      {moved.size > 0 && <p className={review.notice} role="alert"><b>Household matches changed. Nothing was saved.</b> Review the highlighted rows before saving again.</p>}
      {open > 0 && <p className={review.notice} role="status"><b>{open} polic{open === 1 ? 'y needs' : 'ies need'} your review.</b> Choose a household for each highlighted policy or leave it out.</p>}
      <p className="hint">{plan.length ? `Found ${plan.length} polic${plan.length === 1 ? 'y' : 'ies'} for ${homes} household${homes === 1 ? '' : 's'}. ${good.length} will save.` : 'No policies found in that text. Check that it includes the PolicyNumber line.'}</p>
      <div className="tscroll" style={{ maxHeight: 420 }}>
        <table className={`rt ${review.preview}`}>
          <thead><tr><th>Insured</th><th>Policy</th><th>Numbers</th><th>What happens</th></tr></thead>
          <tbody>{plan.map((l, i) => {
            const p = l.contact?.pos?.policies.find(x => x.policyNumber === l.policyNumber);
            return <tr key={i} className={moved.has(l.policyNumber) || l.action === 'review' ? 'posmoved' : l.action === 'skip' ? 'muted' : ''}>
              <td><b>{l.name}</b>{p?.age && <small className="muted"> · {p.age}</small>}</td>
              <td>{l.policyNumber}{p && <small className="muted"> · {p.plans[0]?.plan ? <><AilReference code={p.plans[0].plan}/>{policyLine(p).slice(p.plans[0].plan.length)}</> : policyLine(p)}</small>}</td>
              <td>{p && <>
                {(['home','mobile'] as const).map(field => {
                  const num = p[field];
                  if (!num) return null;
                  return <span className={review.phone} key={field}>{field === 'home' ? 'Home' : 'Mobile'} {phone(num)}
                    {l.contact && isStopped(l.contact,num) && <span className={review.stop}>Opted out · calls blocked</span>}
                  </span>;
                })}
                {fixOf(p).map(f => <span key={f.which} title={f.text} className={review.replace}>
                  {f.which === 'home' ? 'Home' : 'Mobile'} · marked wrong in Impact</span>)}
              </>}</td>
              <td>
                {moved.has(l.policyNumber) && <div><span className={review.flag}>Household match changed</span></div>}
                {l.result}
                {l.options && <fieldset className={review.pick}>
                  <legend>Household for policy {l.policyNumber}</legend>
                  {l.options.map(o => <label key={o.dest}>
                    <input type="radio" name={`pos-household-${i}`} checked={picks[l.policyNumber] === o.dest}
                      onChange={() => choose(l.policyNumber,o.dest)} />
                    <span>{o.label}</span>
                  </label>)}
                </fieldset>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="row2 dlfoot"><button className="btn" onClick={() => setPlan(null)}>Back</button>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!good.length || open > 0} onClick={save}>Save {good.length}</button></span></div>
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


/** Today's numbers for POS households only, the same strip as Today (George, 2026-12-21). */
function PosStrip({ d, ids, left }: { d: D; ids: Set<string>; left: number }) {
  const st = useMemo(() => {
    const ev = d.log.filter(e => ids.has(e.contactId) && sameDay(e.at, d.now, TZ));
    const tags = ev.filter(e => e.kind === 'Tag');
    const real = realPresentations(d.log), booked = realBookings(d.log);
    const sales = d.sales.filter(x => ids.has(x.contactId) && !x.spouse && sameDay(x.at, d.now, TZ));
    return {
      dials: ev.reduce((a, e) => a + (e.kind === 'Dial' ? e.count : 0), 0),
      connects: tags.filter(e => e.kind === 'Tag' && e.reach).length,
      booked: tags.filter(e => booked.has(e)).length,
      calledInto: new Set(tags.filter(e => e.kind === 'Tag' && e.tag.startsWith('CALLED INTO')).map(e => e.contactId)).size,
      presented: new Set(tags.filter(e => real.has(e)).map(e => e.contactId)).size,
      sold: sales.length, alp: d.sales.filter(x => sameDay(x.at, d.now, TZ)).reduce((a, x) => a + saleAlp(x), 0),
    };
  }, [d.log, d.sales, d.now, ids]);
  return <div className="strip">
    {([['Left to dial', left, ''], ['Dials', st.dials, 'blue'], ['Connects', st.connects, 'blue'], ['Booked', st.booked, 'amber'],
      ['Called into', st.calledInto, ''], ['Presented', st.presented, ''], ['POS sold', st.sold, 'green'], ['ALP today', money(st.alp), 'green']] as [string, number | string, string][])
      .map(([l, v, tone]) => <div className="cell" key={l}><span>{l}</span><b className={tone}>{typeof v === 'number' ? v.toLocaleString('en-US') : v}</b></div>)}
  </div>;
}

/** The referrals the household gave (the service checklist was dropped 12/21 9:34 PM: the call is about adding coverage) (George, 2026-12-21). Each
 *  referral becomes a new contact on the Referrals list, so it can be dialed like any other. */
function ServicePanel({ c, d }: { c: Contact; d: D }) {
  const refs = c.pos?.service?.referrals ?? [];
  const [name, setName] = useState(''), [rel, setRel] = useState('Friend'), [num, setNum] = useState('');
  const [where, setWhere] = useState(`${c.city}${c.state ? `, ${c.state}` : ''}`);
  const ok = name.trim().split(/\s+/).length >= 1 && okNum(num);
  const add = () => {
    const [first, ...rest] = name.trim().split(/\s+/);
    const [city, st] = where.split(',').map(x => x.trim());
    const line = planImport([[first, rest.join(' '), num, '', `Referral from ${c.first} ${c.last}`, city ?? '', st || c.state, '', '', `${md(d.now, TZ)}: Referred by ${c.first} ${c.last} (POS policyholder) · ${rel}`]], d.contacts, { now: d.now, nextId: i => `ref-${Date.now().toString(36)}-${i}` })[0];
    const r = { name: name.trim(), relation: rel, phone: digits10(num), at: Date.now(), contactId: line?.ok && line.contact ? line.contact.id : undefined };
    const added = line?.ok && line.contact ? [{ ...line.contact, list: 'Referrals' }] : [];
    d.batch('POS referral', { added, changed: [addReferral(c, r)] }, added.length ? `${r.name} added to your Referrals list.` : `${r.name} saved as a referral${line && !line.ok ? ` (${line.result})` : ''}.`);
    setName(''); setNum('');
  };
  return <section className="panel possvc" id="pos-Referrals" tabIndex={-1}>
    <div className="phead"><h3>Referrals</h3><small className="muted">{refs.length ? `${refs.length} from this household · ` : ''}each one becomes a contact on your Referrals list</small></div>
    <div className="svcrefs">
      {refs.map((r, i) => <div key={i} className="svcref"><span>{r.name}</span><small className="muted">{r.relation} · {phone(r.phone)} · {md(r.at, TZ)}</small>{r.contactId && d.byId.get(r.contactId) ? <span className="pill good">On your list</span> : null}</div>)}
      <form className="ppnew fam" onSubmit={e => { e.preventDefault(); if (ok) add(); }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Referral's name" aria-label="Referral's name" />
        <select value={rel} onChange={e => setRel(e.target.value)} aria-label="How they know them">{['Friend', 'Family', 'Coworker', 'Neighbor', 'Union member', 'Other'].map(x => <option key={x}>{x}</option>)}</select>
        <input value={num} onChange={e => setNum(e.target.value)} placeholder="Phone" aria-label="Referral's phone" inputMode="tel" />
        <input value={where} onChange={e => setWhere(e.target.value)} placeholder="City, ST" aria-label="Referral's city and state" />
        <button className="btn sm primary" disabled={!ok}>Add referral</button>
      </form>
    </div>
  </section>;
}

function NumberOwner({c,id,d,close}:{c:Contact;id:string;d:D;close:()=>void}){
  const people=peopleOf(c);
  const source=people.find(p=>p.numbers.some(n=>n.id===id));
  const number=source?.numbers.find(n=>n.id===id)?.num;
  const [original]=useState(number);
  const [who,setWho]=useState(source?.id??'');
  const [name,setName]=useState('');
  const [relation,setRelation]=useState(source?.relationship??'');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current;el?.showModal();return ()=>el?.close()},[]);
  const duplicate=!who && name.trim() && people.some(p=>samePerson(p.name,name));
  const ok=!!number && number===original && !duplicate && (who?people.some(p=>p.id===who):!!personKey(name));
  return <dialog className={w.assign} ref={dialog} aria-label="Assign household number" onCancel={close} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!ok)return;
      const x=assignHouseholdNumber(c,id,who,relation,name);
      if(x===c){d.say('Check the person and number before saving.');return}
      d.batch('POS number',{changed:[x]},'Household number updated.');
      close();
    }}>
      <h3>Assign household number</h3>
      <div>{phone(original??'')} · {source?.name}</div>
      <label>Whose number is this?
        <select value={who} onChange={e=>{setWho(e.target.value);setRelation(people.find(p=>p.id===e.target.value)?.relationship??'')}}>
          {people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="">+ New household member</option>
        </select>
      </label>
      {!who&&<label>Full name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>}
      {duplicate&&<small>Select the existing household member above.</small>}
      <label>Relationship to {c.first} {c.last}
        <input list="pos-relations" maxLength={40} placeholder="Choose or type a relationship" value={relation} onChange={e=>setRelation(e.target.value)}/>
        <datalist id="pos-relations">{['Self',...RELS,'Partner','Friend','Caregiver'].map(r=><option key={r} value={r}/>)}</datalist>
      </label>
      <small className="muted">Relationship applies to this person. Call history and blocks stay with the number. Policy roles stay unchanged.</small>
      <footer><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={!ok}>Save changes</button></footer>
    </form>
  </dialog>
}
