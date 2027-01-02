'use client';
// Production, George's private pilot (T-030). Submitted comes from his saved Dispatch sales. ICM comes from the reports he
// types in or syncs through the private assistant. Each keeps its own month and date on it. The rules live in src/productionPilot/.
import { useEffect, useMemo, useRef, useState } from 'react';
import { dayOf, dayText, dayTextY, monthText, usd } from '../../src/productionPilot/basics';
import type { Command } from '../../src/productionPilot/commands';
import { type Kind, type Report } from '../../src/productionPilot/doc';
import { icmPanel, statusOf, type Check, type Pilot, type Row, type Urgency } from '../../src/productionPilot/view';
import { describeRestore, readBackup, type Backup } from '../../src/productionPilot/shape';
import { assignedMonth, submitted } from '../../src/productionPilot/sales';
import { liveCredits, type Figure } from '../../src/productionPilot/icm';
import { prodMonth, prodStart } from '../../src/rules/prodMonth';
import { useIcmReceiver } from './icmReceiver';
import { IcmComparison } from './icmComparison';
import { ProductionBridge } from './productionBridge';
import { Worklist, type Bucket } from './productionQueue';
import { ReportChecks } from './pilotActions';
import { NtgTrend } from './ntgTrend';
import { Tracker, Progress, type StageFilter } from './salesTracker';
import { withArchive } from '../../src/productionPilot/icmPreview';
import { pipeline } from '../../src/productionPilot/pipeline';
import { requiredActions } from '../../src/productionPilot/actions';
import { buildWorklist } from '../../src/productionPilot/worklist';
import s from './productionDesk.module.css';
import { CasePanel } from './pilotCase';
import { AddItem, AddPolicy, AddRow, EditItem, IcmChange, LinkPolicy, UpdateIcm, type Say } from './pilotForms';
import { Drawer } from './productionParts';
import type { PilotDesk } from './pilotState';
import { TZ } from './shared';
import c from './pilot.module.css';

const clockF = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
export const at = (ms: number, today: string) => { const d = dayOf(ms, TZ); return `${d === today ? 'today' : dayText(d)} ${clockF.format(ms)}`; };
const PILL: Record<Urgency, string> = { overdue: 'Overdue', today: 'Today', soon: 'Next 2 days', later: 'Later', none: 'No date' };
export const Pill = ({ u, waiting }: { u: Urgency; waiting?: boolean }) => <span className={`${c.pill} ${waiting ? '' : c[`u_${u}`]}`}>{waiting ? 'Waiting' : PILL[u]}</span>;
export const Status = ({ p, id }: { p: Pilot; id: string }) => { const s = statusOf(p, id); return <span className={`${c.status} ${c[`t_${s.tone}`]}`}>{s.text}</span>; };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The days a Dispatch production month covers, so January 2027 reads Dec 21 to Jan 31. */
function monthDays(m: string) { const [y, n] = m.split('-').map(Number); return `${dayText(dayOf(prodStart(y, n, TZ), TZ))} to ${dayText(dayOf(prodStart(y, n + 1, TZ) - 43_200_000, TZ))}`; }

const sections = [['overview','Overview'],['sales','Sales tracker'],['weekly','Weekly reports'],['mtd','MTD production'],['checks','Reconcile'],['statements','Statements']] as const;
type Section = (typeof sections)[number][0];
type Open = null | {what:'item'; kind?:Kind} | { what: 'icm' | 'row' | 'policy' | 'history' | 'reports' } | { what: 'link' | 'moveRow' | 'editItem'; id: string };

export function PilotPage({ desk, say }: { desk: PilotDesk; say: Say }) {
  const p = desk.pilot, [open, setOpen] = useState<Open>(null), [month0, setMonth] = useState<string | null>(null), [icm0, setIcm] = useState<string | null>(null);
  const initial = desk.look.filter;
  const [tab, go] = useState<Section>(initial==='sales'||initial==='checks'?initial:'overview');
  const [bucket, choose] = useState<Bucket>(initial==='waiting'||initial==='done'?initial:'open');
  const [stage, setStage] = useState<StageFilter>('all');
  const sync = useIcmReceiver(desk, !!open || !!desk.look.person);
  const [info, toggle] = useState(false);
  const [hiddenMessage, hide] = useState('');
  const connectionButton = useRef<HTMLButtonElement>(null);
  const [more, showMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (current && nav.current && nav.current.scrollWidth > nav.current.clientWidth)
      nav.current.scrollLeft = Math.max(0, current.offsetLeft - nav.current.offsetLeft - 10);
  }, [tab]);
  useEffect(() => {
    if (sync.previewed || !sync.connected && !sync.busy) toggle(false);
  }, [sync.previewed, sync.connected, sync.busy]);
  useEffect(()=>{hide('');},[sync.message]);
  useEffect(()=>{window.scrollTo({top:0,behavior:'instant'});},[tab]);
  const reports = useMemo(()=>p ? withArchive(p.doc,sync.snapshots) : sync.snapshots,[p,sync.snapshots]);
  const work = useMemo(() => p && buildWorklist(p,requiredActions(p,reports,sync.review)),[p,reports,sync.review]);
  const sales = useMemo(() => p ? pipeline(p,null,TZ) : [], [p]);
  const { setLook } = desk, side = open?.what === 'history' || open?.what === 'reports';
  useEffect(() => { setLook({ side }); }, [setLook, side]);
  if (!p || !work) return <div className={`respage ${c.page}`}><section className="hero"><div className="title"><div className="eyebrow">Private to you</div><h1>Production</h1></div></section>
    <div className={`panel ${c.blank}`} role="status">{desk.state === 'loading' ? 'Loading your saved work\u2026' : <><b>Could not load Production.</b><p>Nothing was changed. Your sales and saved work are where you left them.</p><button className="btn primary" onClick={() => void desk.refresh()}>Try again</button></>}</div></div>;
  const pm = prodMonth(desk.now, TZ), current = `${pm.y}-${String(pm.m).padStart(2, '0')}`, all = [...new Set([current, ...p.closes.flatMap(x => x.insureds.map(i => assignedMonth(i, TZ)))])].sort().reverse(), month = month0 ?? current;
  const icm = icm0 ?? p.months[0] ?? null, last = desk.data!.history[0];
  const jump = (filter: StageFilter) => { setStage(filter); go('sales'); };
  const openPerson = (person: string, item:string|null=null) => desk.setLook({person,item});
  const reconcile = () => go('checks');
  const subset = sales.filter(r=>r.month===month);
  const view = {p,month,months:all,change:setMonth,jump};
  const tracker = { ...view,sales,previews:reports,open:openPerson,checks:work.checks,match:reconcile };
  const visibleRows = liveCredits(p.doc).filter(x=>x.month===icm).reverse();
  const receiver = { disabled:sync.disabled, review:sync.review, saved:sync.saved, save:sync.save };
  const status = desk.busy ? 'Saving…' : desk.note || (last ? 'Saved '+at(last.at,p.today) : 'No saved changes yet');
  const summaries = sync.snapshots.history?.length ?? 0;
  const connectionOpen = info || sync.busy || (!!sync.message && !sync.previewed && hiddenMessage !== sync.message) || !!desk.note;
  const closeConnection = () => {
    hide(sync.message); toggle(false);
    connectionButton.current?.focus();
  };
  const close = () => setOpen(null), show = (r: Row) => (r.insuredId ? desk.setLook({ person: r.insuredId, item: r.item?.id ?? null }) : setOpen({ what: 'editItem', id: r.item!.id }));
  const quick = async (x: Command) => { const r = await desk.save(x); if (r.ok) say(r.says); else if (!r.gone) say(r.error, 'warn'); };
  return <div className={`respage ${c.page}`}>
    {sync.input}
    <div className={s.wrap}>
      {desk.from && <button className={'linkish '+c.back} onClick={desk.back}>‹ Back to {desk.from==='home'?'Home':'Today'}</button>}
      <div className={s.toolbar}>
        <nav ref={nav} aria-label="Production views" className={'subtabs '+s.nav}>{sections.map(([id,name])=>
          <button key={id} aria-current={tab===id?'page':undefined} className={tab===id?'on':''}
            onClick={()=>{ if(id==='sales')setStage('all');go(id); }}>{name}{id==='checks' && p.checks.length>0?' · '+p.checks.length+' to confirm':''}</button>)}
        </nav>
        <div className={s.tools} onKeyDown={e=>{if(more && e.key==='Escape'){showMore(false);moreButton.current?.focus();}}}>
          <button className={'btn sm '+s.moreTools} ref={moreButton} aria-expanded={more}
            onClick={()=>showMore(!more)}>Tools {more?'⌃':'⌄'}</button>
          <div className={s.extraTools} data-open={more}>
          <button className="btn sm" title={status} onClick={()=>setOpen({what:'history'})}>History</button>
          <button className="btn sm" onClick={()=>void desk.refresh()} disabled={desk.busy} aria-label="Refresh saved work" title="Refresh saved work">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>
          </button>
          </div>
          {sync.enabled && <button ref={connectionButton} className={'btn sm '+(sync.connected?s.connected:s.connect)} onClick={()=>{
            if(sync.connected){hide(sync.message);toggle(!connectionOpen);}else {toggle(true);sync.connect();}
          }} disabled={!sync.connected && sync.disabled} aria-expanded={connectionOpen}>
            {sync.connected?<><i/> Assistant{sync.previewed?' · Preview':''} {connectionOpen?'⌃':'⌄'}</>:sync.busy?'Connecting…':'Connect Dispatch Assistant'}</button>}
        </div>
      </div>
      {sync.previewed && !connectionOpen && <div className={s.previewSummary} role="status">
        {summaries ? plural(summaries,'weekly report') : 'Report preview'} · Temporary · Up to 1 hour
      </div>}
      {connectionOpen &&
        <div className={s.connection} role="status"><span>{desk.note || (sync.busy?'Checking ICM…':sync.message || status)}
          {sync.connected && (summaries>0 || sync.review) && <small>{summaries>0 && plural(summaries,'weekly report')+' · '}Previews clear on disconnect or after one hour.</small>}</span>
          {sync.connected && <button className="btn sm" onClick={()=>{sync.stop();closeConnection();}}>Disconnect</button>}
          {!desk.note && !sync.busy && <button className="linkish" onClick={closeConnection}>Hide</button>}</div>}
      {tab==='overview' && <>
        <div className={s.overview}>
          <Worklist p={p} {...work} bucket={bucket} choose={choose} onTask={show} onClosed={i=>i.insuredId&&openPerson(i.insuredId,i.id)}
            track={kind=>setOpen({what:'item',kind})} reconcile={reconcile} reviews={work.checks}/>
          <Progress {...view} dates={monthDays(month)} sales={subset} mtd={()=>{setIcm(month);go('mtd');}} />
        </div>
        <Tracker {...tracker} compact filter="all"/>
      </>}
      {tab==='sales' && <Tracker {...tracker} filter={stage}/>}
    </div>
    {tab==='weekly' && <IcmComparison data={reports} temporary={sync.snapshots} pilot={p} disabled={sync.disabled} open={openPerson} clear={sync.clearReview} />}
    {tab==='mtd' && <>
      <div className={c.money}>
        <Submitted p={p} month={month} months={all} onMonth={setMonth}/>
        <Icm p={p} month={icm} onMonth={setIcm} onRow={()=>setOpen({what:'row'})} onReports={()=>setOpen({what:'reports'})} onUpdate={()=>setOpen({what:'icm'})}/>
      </div>
      <p className={c.clocks}>Dispatch groups sales by assigned production month. ICM uses the month printed on the report. Check policy rows before comparing the totals.</p>
      <NtgTrend doc={p.doc} month={icm} choose={setIcm}/>
      {icm && <section className={'panel '+s.ledger}>
        <div className={s.head}><div><h2>ICM production rows</h2><div className={s.muted}>{monthText(icm)} · Saved signed rows by run date</div></div>
          <button className="btn sm" onClick={()=>setOpen({what:'reports'})}>Report history</button></div>
        <div className={s.ledgerLabels}><span>Run</span><span>Insured / policy</span><span>Gross</span><span>Net</span></div>
        {visibleRows.map(x=>{
          const policy=x.policyId?p.doc.policies[x.policyId]:null, id=policy?.insuredId;
          const who=id && (p.people.get(id)?.name || p.doc.labels[id]?.name);
          return <button className={s.ledgerLine} key={x.id} onClick={()=>id&&who?openPerson(id):reconcile()}>
            <span>{dayText(x.run)}</span><span><b>{who||'Confirm match'}</b><small>{[policy?.number,x.ref].filter(Boolean).join(' · ')}</small></span>
            <span>{usd(x.gross,true)}</span><b className={x.net<0?s.red:''}>{usd(x.net,true)}</b></button>;
        })}
        {!visibleRows.length && <div className={s.empty}>No policy rows saved for this month.</div>}
        <div className={s.note}>A row explains part of the report. It never adds to the official MTD total a second time.</div>
      </section>}
    </>}
    {tab==='checks' && <>
      <section className={'panel '+c.block} aria-label="To confirm">
        <header className={c.ph}><h2>To confirm <small>{p.checks.length}</small></h2>
          <button className="btn sm" onClick={()=>setOpen({what:'policy'})}>Add policy</button></header>
        {p.checks.length ? <ul className={c.checks}>{p.checks.map(k=><CheckRow key={k.key} k={k} p={p} busy={desk.busy}
          onDo={x=>void quick(x)} onOpen={setOpen} onPerson={openPerson} />)}</ul> :
          <p className={c.none}>No unmatched records in saved work.</p>}
      </section>
      <ReportChecks key={sync.version} rows={work.checks} disabled={sync.disabled} open={openPerson} onTask={show}
        onTrack={()=>setOpen({what:'item'})} onReports={m=>{setIcm(m);setOpen({what:'reports'});}}/>
      <ProductionBridge {...receiver} key={'matches'+sync.version} policies/>
    </>}
    {tab==='statements' && <ProductionBridge {...receiver} key={'pay'+sync.version}/>}
    {desk.look.person && <CasePanel data={reports} key={desk.look.person} desk={desk} id={desk.look.person} say={say} />}
    {open?.what === 'icm' && <UpdateIcm desk={desk} month={icm} onClose={close} say={say} />}
    {open?.what === 'row' && <AddRow desk={desk} month={icm} onClose={close} say={say} />}
    {open?.what === 'item' && <AddItem kind={open.kind} desk={desk} onClose={close} say={say} />}
    {open?.what === 'policy' && <AddPolicy desk={desk} insuredId={null} onClose={close} say={say} />}
    {open?.what === 'link' && <LinkPolicy desk={desk} id={open.id} onClose={close} say={say} />}
    {open?.what === 'editItem' && p.doc.items[open.id] && <EditItem desk={desk} item={p.doc.items[open.id]} onClose={close} say={say} />}
    {open?.what === 'moveRow' && <IcmChange desk={desk} title="Which policy is this row for?" ask="It counts on one policy only. The ICM total stays the same." fields={['policy']} make={v => ({ do: 'creditMove', id: open.id, policyId: v.policyId })} onClose={close} say={say} />}
    {open?.what === 'reports' && icm && <Reports desk={desk} month={icm} onClose={close} say={say} />}
    {open?.what === 'history' && <History desk={desk} onClose={close} say={say} />}
  </div>;
}

// ---------- The two totals ----------

function Submitted({ p, month, months, onMonth }: { p: Pilot; month: string; months: string[]; onMonth: (m: string) => void }) {
  const t = submitted(p.closes, month, TZ), off = [t.noProd && `${t.noProd} No prod`, t.declined && `${t.declined} Declined`].filter(Boolean).join(' and ');
  return <section className={`panel ${c.total}`} aria-label="Submitted in Dispatch">
    <header><h2>Submitted in Dispatch</h2><select aria-label="Dispatch production month" value={month} onChange={e => onMonth(e.target.value)}>{months.map(m => <option key={m} value={m}>{monthText(m)}</option>)}</select></header>
    <p className={c.scope}>Production month, {monthDays(month)}. By the month each sale is assigned to.</p>
    <dl className={c.figures}>
      <div><dt>Original ALP</dt><dd>{usd(t.original)}</dd><dd className={c.small}>as sold, never reduced</dd></div>
      <div><dt>Counts in Dispatch</dt><dd>{usd(t.countable)}</dd><dd className={c.small}>{off ? `${usd(t.countable - t.original)} from ${off}` : 'No exclusions this month'}</dd></div>
    </dl>
    <p className={c.foot}>{plural(t.closes, 'close')} {'\u00b7'} {plural(t.insureds, 'person', 'people')} insured {'\u00b7'} Standard {usd(t.standard)} {'\u00b7'} Trial {usd(t.trial)}</p>
    {t.copies.rows > 0 && <p className={`${c.foot} ${c.amber}`}>{usd(t.copies.original)} is not in these totals, because Dispatch has {t.copies.rows === 1 ? 'a sale' : 'sales'} saved twice. Home still counts {t.copies.rows === 1 ? 'it' : 'them'} until you fix Results.</p>}
    {t.again.rows > 0 && <p className={`${c.foot} ${c.amber}`}>{usd(t.again.original)} of this may be the same sale entered twice. See Reconcile.</p>}
  </section>;
}

const Change = ({ f }: { f: Figure }) => f.before ? <span className={f.change! < 0 ? c.down : f.change ? c.up : c.quiet}>{f.change ? usd(f.change, true) : 'No change'} since {dayText(f.before.asOf)}</span> : <span className={c.quiet}>first report</span>;
function Icm({ p, month, onMonth, onRow, onReports, onUpdate }: { p: Pilot; month: string | null; onMonth: (m: string) => void; onRow: () => void; onReports: () => void; onUpdate: () => void }) {
  if (!month) return <section className={`panel ${c.total}`} aria-label="Posted in ICM"><header><h2>Posted in ICM</h2></header><p className={c.scope}>No report entered yet. That is not the same as zero.</p><div><button className="btn primary" onClick={onUpdate}>Enter the first ICM report</button></div></section>;
  const { view: v, net: e } = icmPanel(p, month), cell = (label: string, f: Figure | null) => <div><dt>{label}</dt><dd>{f ? usd(f.value) : <span className={c.missing}>Not entered</span>}</dd><dd className={c.small}>{f ? <><Change f={f} />{f.asOf !== v.asOf && <> {'\u00b7'} as of {dayText(f.asOf)}</>}</> : 'not the same as zero'}</dd></div>;
  return <section className={`panel ${c.total}`} aria-label="Posted in ICM">
    <header><h2>Posted in ICM</h2><select aria-label="ICM month" value={month} onChange={x => onMonth(x.target.value)}>{!p.months.includes(month) && <option value={month}>{monthText(month)}</option>}{p.months.map(m => <option key={m} value={m}>{monthText(m)}</option>)}</select></header>
    <p className={c.scope}>{v.asOf ? `ICM month to date, as of the ${dayTextY(v.asOf)} report. ${v.reports[0]?.id.startsWith('icm-mtd-') ? 'Synced with Dispatch Assistant.' : 'Entered manually.'}` : 'No MTD report entered for this month.'}</p>
    <dl className={c.figures}>{cell('Gross', v.gross)}{cell('Net', v.net)}</dl>
    <p className={c.foot}>{e && e.rows > 0 ? <>Net by row · {usd(e.matched)} on policies{e.held !== 0 && <>, <b className={c.amber}>{usd(e.held)} held</b></>}, {usd(e.rest)} with no row{e.later > 0 && `. ${plural(e.later, 'row')} dated after this report`}</> : 'No ICM rows saved for this report yet.'}</p>
    <div className={c.links}><button className="btn primary sm" onClick={onUpdate}>{v.asOf ? 'Update ICM' : p.months.length ? 'Enter ICM report' : 'Enter the first ICM report'}</button><button className="linkish" onClick={onRow}>Add an ICM row</button><button className="linkish" onClick={onReports}>All reports for {monthText(month)} ({v.reports.length})</button></div>
  </section>;
}

function Reports({ desk, month, onClose, say }: { desk: PilotDesk; month: string; onClose: () => void; say: Say }) {
  const p = desk.pilot!, v = icmPanel(p, month).view, [gone, setGone] = useState<Report | null>(null);
  return <Drawer label={`ICM reports for ${monthText(month)}`} onClose={onClose}><header className={c.dh}><div><h2>ICM reports, {monthText(month)}</h2><p className={c.hint}>Each one is a running total. The newest is the answer.</p></div><button className="iconbtn" aria-label="Close" onClick={onClose} data-first>{'\u2715'}</button></header>
    <div className={c.db}><div className={c.scroll}><table className={c.table}><thead><tr><th>Report</th><th className={c.n}>Gross</th><th className={c.n}>Net</th><th className={c.n}>Net change</th><th></th></tr></thead><tbody>
      {v.reports.map((r, i) => <tr key={r.id}><td>{dayTextY(r.asOf)}{i === 0 && <small>Newest</small>}{r.note && <small>{r.note}</small>}</td><td className={c.n}>{usd(r.gross)}</td><td className={c.n}><b>{usd(r.net)}</b></td><td className={`${c.n} ${(r.netChange ?? 0) < 0 ? c.down : c.up}`}>{r.netChange == null ? '' : usd(r.netChange, true)}</td><td><button className="linkish" onClick={() => setGone(r)}>Remove</button></td></tr>)}</tbody></table></div>
      {v.old.length > 0 && <><h3>Replaced or removed</h3><ul className={c.log}>{v.old.map(r => <li key={r.id}><span>{dayText(r.asOf)} report: gross {usd(r.gross)}, net {usd(r.net)}</span><small>{r.voided ? `Removed: ${r.voided.why}` : 'Replaced by a corrected report'}</small></li>)}</ul></>}
    </div>
    {gone && <IcmChange desk={desk} title={`Remove the ${dayText(gone.asOf)} report?`} ask="Use this for a report typed by mistake. It stays in the history, and you can undo it." fields={['why']} make={x => ({ do: 'reportVoid', id: gone.id, why: x.why })} onClose={() => setGone(null)} say={say} />}
  </Drawer>;
}

// ---------- Queue ----------

function CheckRow({ k, p, busy, onDo, onOpen, onPerson }: { k: Check; p: Pilot; busy: boolean; onDo: (x: Command) => void; onOpen: (o: Open) => void; onPerson: (id: string) => void }) {
  const f = k.fix, [pick, setPick] = useState('');
  return <li><b>{k.title}</b><p>{k.text}</p><div className={c.fix}>
    {f?.do === 'match' && (f.choices.length > 1 ? <><select aria-label="Sale it belongs to" value={pick} onChange={e => setPick(e.target.value)}><option value="">Pick the sale</option>{f.choices.map(x => <option key={x.spot} value={x.spot}>{x.label}</option>)}</select><button className="btn" disabled={!pick || busy} onClick={() => onDo({ do: 'match', spot: pick, insuredId: f.insuredId })}>Confirm the match</button></> : <button className="btn" disabled={busy} onClick={() => onDo({ do: 'match', spot: f.choices[0].spot, insuredId: f.insuredId })}>Yes, it is {f.choices[0].label}</button>)}
    {f?.do === 'separate' && <button className="btn" disabled={busy} onClick={() => onDo({ do: 'separate', spot: f.spot })}>Yes, a separate person</button>}
    {f?.do === 'again' && <button className="btn" disabled={busy} onClick={() => onDo({ do: 'separate', spot: f.spot })}>It is a real second sale</button>}
    {f?.do === 'renamed' && <><button className="btn" disabled={busy} onClick={() => onDo({ do: 'match', spot: f.spot, insuredId: f.insuredId })}>Same person, {f.was} is {f.now}</button><button className="btn" disabled={busy} onClick={() => onDo({ do: 'separate', spot: f.spot })}>Different person</button></>}
    {f?.do === 'policy' && <button className="btn" onClick={() => onOpen({ what: 'link', id: f.id })}>Match the policy</button>}
    {f?.do === 'credit' && <button className="btn" onClick={() => onOpen({ what: 'moveRow', id: f.id })}>Pick the policy</button>}
    {f?.do === 'item' && <button className="btn" onClick={() => onOpen({ what: 'editItem', id: f.id })}>Match it</button>}
    {k.insuredId && (p.people.has(k.insuredId) || p.doc.labels[k.insuredId]) && <button className="linkish" onClick={() => onPerson(k.insuredId!)}>Open the case</button>}</div></li>;
}

// ---------- Sales ----------

function History({ desk, onClose, say }: { desk: PilotDesk; onClose: () => void; say: Say }) {
  const p = desk.pilot!, rev = desk.data!.revision, [ask, setAsk] = useState<number | null>(null), [error, setError] = useState<string | null>(null), [file, setFile] = useState<{ name: string; backup: Backup; on: number } | null>(null), turn = useRef(0);
  const undo = async (r: number) => { const x = await desk.undo(r); if (!x.ok && x.gone) return; setAsk(null); if (x.ok) { say(x.says); setError(null); } else setError(x.error); };
  const down = async () => {
    const r = await desk.backup();
    if (!r.ok) { if (!r.gone) setError(r.error); return; }   // after a change of person there is no file and no message
    const b = r.backup, a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' })); a.download = `production-pilot-${p.today}-change-${b.revision}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setError(null); say(`Backup downloaded, up to change ${b.revision}. It has client names in it, so keep it private.`);
  };
  const read = async (f: File | undefined) => {
    if (!f) return;
    const mine = ++turn.current; setFile(null); setError(null);   // the file picked before never stays ready to restore
    let x: unknown = null;
    try { x = f.size > 12_000_000 ? null : JSON.parse(await f.text()); } catch { /* said below */ }
    if (mine !== turn.current) return;
    const b = readBackup(x);
    if (b.ok) setFile({ name: f.name, backup: b.backup, on: rev }); else setError(b.error);
  };
  const restore = async () => { const r = await desk.restore(file!.backup, file!.on); if (r.ok) { say(r.says); setFile(null); setError(null); } else if (!r.gone) setError(r.error); };
  const v = file && describeRestore(desk.data!.doc, file.backup), same = !!v && !v.back && !v.changed && !v.removed && !v.matches, moved = !!file && file.on !== rev;
  return <Drawer label="History" onClose={onClose}><header className={c.dh}><div><h2>History</h2><p className={c.hint}>Every change, newest first. Undo puts back exactly what that change replaced.</p></div><button className="iconbtn" aria-label="Close" onClick={onClose} data-first>{'\u2715'}</button></header>
    <div className={c.db}>{error && <p className={c.problem} role="alert">{error}</p>}
      {file && v && <div className={c.warnbox} role="region" aria-label="Restore"><p><b>Restore {file.name}?</b></p>
        <p>Made {dayTextY(dayOf(file.backup.at, TZ))} at {clockF.format(file.backup.at)}, up to change {file.backup.revision}. You are on change {rev} now. It holds {v.holds.map(h => `${h.count} ${h.label}`).join(', ')}.</p>
        {same ? <p>That is the same as what is here now, so there is nothing to restore.</p> : <ul><li>{[v.back && `${v.back} put back`, v.changed && `${v.changed} changed to how ${v.changed === 1 ? 'it was' : 'they were'}`, v.removed && `${v.removed} entered since then taken out`, v.matches && `${v.matches} confirmed ${v.matches === 1 ? 'match goes' : 'matches go'} back to how ${v.matches === 1 ? 'it was' : 'they were'}`].filter(Boolean).join(', ')}.</li><li>Your history here stays. The restore is added to it as one change, and you can undo it.</li><li>Your Dispatch sales don&rsquo;t change.</li></ul>}
        {moved && !same && <p>Something was saved after you picked this file. The counts above are up to date now.</p>}
        <div className={c.fix}>{!same && (moved ? <button className="btn" onClick={() => { setError(null); setFile({ ...file, on: rev }); }}>I looked again</button> : <button className="btn primary" disabled={desk.busy} onClick={() => void restore()}>Restore it</button>)}<button className="linkish" onClick={() => { turn.current++; setFile(null); setError(null); }}>Cancel</button></div></div>}
      {desk.data!.history.length ? <ol className={c.log}>{desk.data!.history.map(h => <li key={h.revision} className={h.undone ? c.struck : ''}><span>{h.says}</span><small>{at(h.at, p.today)}{h.undone && ' \u00b7 taken back'}</small>
        {!h.undone && (ask === h.revision ? <span className={c.fix}><button className="btn sm" disabled={desk.busy} onClick={() => void undo(h.revision)}>Yes, undo this</button><button className="linkish" onClick={() => setAsk(null)}>Keep it</button></span> : <button className="linkish" onClick={() => { setAsk(h.revision); setError(null); }}>Undo</button>)}</li>)}</ol> : <p className={c.quiet}>Nothing saved yet.</p>}
      <h3>Backup</h3><p className={c.hint}>A backup holds everything you entered here and its whole history. Your Dispatch sales are not in it and are never changed by a restore.</p>
      <div className={c.fix}><button className="btn" onClick={() => void down()}>Download a backup</button><label className={`btn ${c.pickfile}`}>Restore from a file<input type="file" accept="application/json,.json" onChange={e => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
    </div></Drawer>;
}
