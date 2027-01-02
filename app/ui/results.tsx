// Results: the old Results, Sales, No Sales, Best Times and Daily Summary tabs as one page with subtabs.
// Every number is computed from the Activity Log and the sale / no-sale records (src/reports/results.ts).
'use client';
import { realPresentations } from '../../src/reports/presented';
import { tagKind } from '../../src/rules/tags';
import type { ReachFilter } from './experienceMetrics';
import { ShowPatterns } from './showPatterns';
import { useSort } from './sort';
import { Fragment, createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import * as R from '../../src/reports/results';
import { reachByDial } from '../../src/rules/stats';
import { PeriodNav } from './homeExec';
import { PeriodReview } from './periodReview';
import { prodMonth, productionWindow } from '../../src/rules/prodMonth';
import { addDays, parts, startOfDay } from '../../src/rules/time';
import { matchingContacts } from './experienceMetrics';
import { Dialog, TZ_NAME, TZ_ABBR, TZ, saveText, Reach, useBackdropClose, NoteText } from './shared';
import { factsByTopic, lastCallNotes } from '../../src/brief/profile';
import { notesNewestFirst } from '../../src/rules/notes';
import type { Contact } from '../../src/rules/types';
import { ChangeResult, contactFor, type OnResult } from './appointments';
import { recordKey } from '../../src/rules/records';
import { SOURCE_LABEL, pAt, asWritten, ratedText, type SaleRecord, type NoSaleRecord } from '../../src/rules/results';
import { OutsideSaleForm } from './forms';
import { Panel, Kpi, Legend, Columns, Rows, Donut, Split, Delta, fmt$, fmtK, pctTxt } from './charts';

type D = ReturnType<typeof useDialer>;
/** What a click on a chart opens: the sales and no-sales behind that bar, slice or row. The records, not their places in the
 *  list, which move when a sale is added with an earlier date. */
type DrillT = { title: string; sub?: string; sales: SaleRecord[]; noSales: NoSaleRecord[] };
/** Open the records matching these tests. */
type Pick = (title: string, s?: ((x: SaleRecord) => boolean) | null, n?: ((x: NoSaleRecord) => boolean) | null, sub?: string) => void;
const dayOf = (t: number) => startOfDay(t, TZ);
const wdOf = (t: number) => (parts(t, TZ).wd + 6) % 7;
type Tab = 'shows' | 'team' | 'overview' | 'sales' | 'pres' | 'dialing' | 'history';
/** True when Results shows a group of people (George, 2026-12-20): their numbers added up, nothing to edit. */
export const TeamView = createContext(false);
/** In a team view, the name of the agent a record belongs to (contact ids there are 'agent:id'). */
export const AgentOf = createContext((id: string) => id.split(':')[0]);
/** In a team view, open the Sales tab of whoever a record belongs to, when this viewer may. */
export const OpenAgent = createContext<{ can: (agent: string) => boolean; open: (agent: string) => void } | null>(null);
/** Team records are read-only. This says whose it is and goes to where it can be changed. */
function Owner({ id, sold }: { id: string; sold?: boolean }) {
  const name = useContext(AgentOf)(id), go = useContext(OpenAgent), agent = id.split(':')[0];
  return <><p className="hint">{sold ? `Sold by ${name}` : `${name}\u2019s contact`}. The team view is read-only.</p>
    {go?.can(agent) && <div className="dacts"><button className="btn" onClick={() => go.open(agent)}>Open {name}&rsquo;s sales to change it</button></div>}</>;
}
type RangeKind = 'today' | 'week' | 'month' | '30d' | 'all';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['sales', 'Sales'], ['pres', 'Presentations'], ['shows','Show patterns'], ['dialing', 'When & where to dial'], ['history', 'Daily history']];
const TEAM_TABS: [Tab, string][] = [['team', 'Team overview'], ['overview', 'Funnel & trends'], ['sales', 'Sales'], ['pres', 'Presentations'], ['dialing', 'When & where to dial'], ['history', 'Daily history']];
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const mdShort = f({ month: 'short', day: 'numeric' }), wdMd = f({ weekday: 'short', month: 'numeric', day: 'numeric' });
const wkLabel = (a: number, b: number) => { const e = parts(b - 1, TZ).d; return e === parts(a, TZ).d ? mdShort.format(a) : `${mdShort.format(a)}–${e}`; };
const rate = (b: { reached: number; dials: number }) => Math.min(1, R.pct(b.reached, b.dials));
const MIN = 30;   // trust a rate once it has about 30 dials

type OnMail = (c: Contact, kind: 'sale' | 'forms' | 'cv') => void;
export function ResultsPage({ evidenceAgent, homeReport, d, onDial, onResult, onText, onMail, head, team, title }: { evidenceAgent?:string; homeReport?: { range?: R.Range } | null; d: D; onDial: (id: string) => void; onResult: OnResult; onText?: (id: string) => void; onMail?: OnMail;
  /** the Me / Team switch and the people picker (George, 2026-12-20) */ head?: ReactNode;
  /** set when showing a team: the Team overview and daily history panels */ team?: { overview: ReactNode; daily: ReactNode }; title?: string }) {
  const key = team ? 'dispatch-results-tab-team' : 'trucker-results-tab';
  const tabs = team ? TEAM_TABS : evidenceAgent ? TABS : TABS.filter(([id])=>id!=='shows');
  const [tab0, setTab] = useState<Tab>(() => { if (homeReport) return 'overview'; try { return (localStorage.getItem(key) as Tab) || tabs[0][0]; } catch { return tabs[0][0]; } });
  useEffect(() => { if (homeReport) return; try { setTab((localStorage.getItem(key) as Tab) || tabs[0][0]); } catch { setTab(tabs[0][0]); } }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const tab: Tab = tabs.some(x => x[0] === tab0) ? tab0 : tabs[0][0];
  const origin = homeReport?.range;
  const historicalMonth = origin && origin.from === prodMonth(origin.from, TZ).start &&
    origin.to === prodMonth(origin.from, TZ).next && origin.label !== 'Custom' ? origin.from : null;
  const [rk, setRk] = useState<RangeKind | 'home'>(homeReport?.range && historicalMonth == null ? 'home' : 'month');
  const [drill, setDrill] = useState<DrillT | null>(null);
  const drillFor = (scope: D): Pick => (title, sp, np, sub) => setDrill({ title, sub,
    sales: sp ? d.sales.filter(x => sp(x) && (scope === d || scope.sales.includes(x))).reverse() : [],
    noSales: np ? d.noSales.filter(x => np(x) && (scope === d || scope.noSales.includes(x))).reverse() : [] });
  const pick = (t: Tab) => { setTab(t); try { localStorage.setItem(key, t); } catch { /* */ } };
  const first = d.log[0]?.at ?? d.now;
  const [selectedMonth, selectMonth] = useState<number | null>(historicalMonth);
  const pm = productionWindow(d.now, selectedMonth, TZ);
  const range = useMemo(() => rk === 'home' && homeReport?.range ? homeReport.range :
    rk === 'month' && !pm.current ? { from: pm.start, to: pm.next, label: pm.title } :
    R.rangeFor(rk === 'home' ? 'month' : rk, d.now, TZ, first), [rk, d.now, first, homeReport, pm.current, pm.start, pm.next, pm.title]);
  const period = rk === 'month' ? pm.label + ' ' + pm.y + ' · Production month' : range.label;
  const bounds = (at: number) => f({ month: 'short', day: 'numeric', year: 'numeric' }).format(at);
  const lastDay = addDays(range.to, -1, TZ);
  // This month (live) and All time keep the Sales tab as it was: goal panel, charts and the all-time "Latest sales" ledger.
  const liveLedger = rk === 'all' || (rk === 'month' && pm.current);
  const all = useMemo(() => R.rangeFor('all', d.now, TZ, first), [d.now, first]);
  const who = useMemo(() => {
    const fromLog = new Map(d.log.map(e => [e.contactId, e]));
    const recs = new Map([...d.sales, ...d.noSales].filter(x => x.who).map(x => [x.contactId, x.who!]));
    return (id: string): R.Who => {
      const c = d.byId.get(id);
      if (c) return { first: c.first, last: c.last, phone: c.phone || c.backup, company: c.company, list: c.list };
      const w = recs.get(id); if (w) return w;
      const e = fromLog.get(id);
      return { first: e?.first ?? '', last: e?.last ?? '', phone: e?.phone ?? '', company: '', list: e?.list ?? '' };
    };
  }, [d.byId, d.log, d.sales, d.noSales]);

  const [activity,inspect]=useState<Inspection|null>(null);
  useTips();
  // Truckers / Hardcards / POS apart (George, 2026-12-21: POS is its own kind of presentation). The Sales ledger keeps
  // every sale (it edits sales by their place in the list), with the list shown on each row.
  // Filters only apply during this visit. A saved list must never silently
  // restrict production when an agent returns to Results or opens Sales.
  const [kind, setKind] = useState<'all' | 'truckers' | 'hardcards' | 'pos'>('all');
  const hasPos = useMemo(() => d.contacts.some(c => c.list === 'POS') || d.sales.some(x => x.who?.list === 'POS'), [d.contacts, d.sales]);
  const allowListFilter = hasPos && (tab === 'overview' || tab === 'pres' || tab === 'dialing');
  const dd: D = useMemo(() => {
    if (!allowListFilter || kind === 'all') return d;
    const kOf = (list: string | undefined) => (list === 'POS' ? 'pos' : list === 'Hardcards' ? 'hardcards' : 'truckers');
    const listOf = new Map<string, string>();
    for (const e of d.log) listOf.set(e.contactId, e.list);
    for (const x of [...d.sales, ...d.noSales]) if (x.who?.list) listOf.set(x.contactId, x.who.list);
    for (const c of d.contacts) listOf.set(c.id, c.list);
    const keep = (id: string) => kOf(listOf.get(id)) === kind;
    return { ...d, contacts: d.contacts.filter(c => keep(c.id)), log: d.log.filter(e => keep(e.contactId)), sales: d.sales.filter(x => keep(x.contactId)), noSales: d.noSales.filter(x => keep(x.contactId)) };
  }, [d, kind, allowListFilter]);
  const pickR = drillFor(dd);
  return (
    <div className="respage">
      <section className="hero">
        <div className="title">
          <div className="eyebrow">{tab === 'history' || tab === 'team' ? 'Results' : <>{period} · {bounds(range.from)}{lastDay > range.from && ' – ' + bounds(lastDay)}</>}</div>
          <h1>{title ?? 'Results'}</h1>
          {rk === 'month' && tab !== 'history' && tab !== 'team' && <PeriodNav now={d.now} selected={selectedMonth}
            select={value => { selectMonth(value); setRk('month'); }} context={tab === 'sales' ? 'Sales ledger' : 'Results'} />}
        </div>
        <div className="rtools">
          {head}
          {allowListFilter && <div className="seg mini" role="group" aria-label="Which contacts">
            {([['all', 'All'], ['truckers', 'Truckers'], ['hardcards', 'Hardcards'], ['pos', 'POS']] as const).map(([k, l]) =>
              <button key={k} aria-pressed={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}
          </div>}
          {tab !== 'history' && tab !== 'team' && (
            <div className="seg mini" role="group" aria-label="Date range">
              {historicalMonth == null && homeReport?.range && <button className={rk === 'home' ? 'on' : ''} aria-pressed={rk === 'home'} onClick={() => setRk('home')}>{homeReport.range.label}</button>}
              {([['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['30d', 'Last 30 days'], ['all', 'All time']] as [RangeKind, string][]).map(([k, l]) =>
                <button key={k} aria-pressed={rk === k && (k !== 'month' || pm.current)} className={rk === k && (k !== 'month' || pm.current) ? 'on' : ''} onClick={() => { selectMonth(null); setRk(k); }}>{l}</button>)}
            </div>
          )}
        </div>
      </section>
      <nav className="subtabs" aria-label="Results sections">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => pick(k)}>{l}</button>)}
      </nav>
      <TeamView.Provider value={!!team}>
      <Inspect.Provider value={inspect}>
      {activity && <Activity detail={activity} d={d} r={activity.range??range} close={()=>inspect(null)}/>}
      {dd !== d && <div className="hint">Filtered by contact list. The production month total and sales ledger include all lists. <button className="linkish" onClick={()=>setKind('all')}>Show all contacts</button></div>}
      <div className="rgrid">
        {tab === 'team' && team?.overview}
        {tab === 'overview' && rk === 'month' && <PeriodReview key={pm.start} period={pm} sales={d.sales} tz={TZ} goal={d.goal} open={drillFor(d)} />}
        {team && tab==='overview' && <AgentComparison d={dd} r={range} pick={pickR}/>}
        {tab === 'overview' && <Overview d={dd} r={range} pick={pickR} />}
        {tab === 'sales' && <Sales d={d} who={who} all={liveLedger ? all : range} live={liveLedger} pick={pickR} onDial={onDial} onResult={onResult} onText={onText} onMail={onMail} />}
        {tab === 'pres' && <Presentations d={dd} r={range} who={who} pick={pickR} />}
        {tab === 'dialing' && <Dialing d={dd} r={range} />}
        {tab==='shows' && !team && evidenceAgent && <ShowPatterns key={evidenceAgent} agent={evidenceAgent} contacts={d.contacts} log={d.log} range={range} tz={TZ} />}
        {tab === 'history' && (team ? team.daily : <History d={d} pick={pickR} />)}
      </div>
      </Inspect.Provider>
      {drill && <Drill team={!!team} d={d} t={drill} who={who} onClose={() => setDrill(null)} onDial={id => { setDrill(null); onDial(id); }} onResult={onResult} onText={onText ? id => { setDrill(null); onText(id); } : undefined} onMail={onMail} />}
      </TeamView.Provider>
    </div>
  );
}

/** The side sheet a chart click opens. It says itself whether it is showing a team, so where it sits in the page never decides
 *  whether other people's sales can be changed from it (George, 2026-12-26). */
export function Drill({ team, ...p }: { team: boolean } & Parameters<typeof DrillSheet>[0]) {
  return <TeamView.Provider value={team}><DrillSheet {...p} /></TeamView.Provider>;
}
/** Every sale and no-sale behind it. Click one for the dialer or to change it. */
function DrillSheet({ d, t, who, onClose, onDial, onResult, onText, onMail }: { d: D; t: DrillT; who: (id: string) => R.Who; onClose: () => void; onDial: (id: string) => void; onResult: OnResult; onText?: (id: string) => void; onMail?: OnMail }) {
  const teamRO = useContext(TeamView);
  const [open, setOpen] = useState<string | null>(t.sales.length + t.noSales.length === 1 ? (t.sales.length ? 's' + recordKey('sales', t.sales[0]) : 'n' + recordKey('noSales', t.noSales[0])) : null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-bg')) onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const items = [
    ...t.sales.map(x => { const key = recordKey('sales', x), i = d.sales.findIndex(y => recordKey('sales', y) === key); return { key: 's' + key, kind: 'sold' as const, i, rec: d.sales[i] as SaleRecord | NoSaleRecord | undefined }; }),
    ...t.noSales.map(x => { const key = recordKey('noSales', x), i = d.noSales.findIndex(y => recordKey('noSales', y) === key); return { key: 'n' + key, kind: 'presented' as const, i, rec: d.noSales[i] as SaleRecord | NoSaleRecord | undefined }; }),
  ].filter(x => x.rec).sort((a, b) => b.rec!.at - a.rec!.at);
  const alp = items.reduce((a, x) => a + (x.kind === 'sold' ? (x.rec as SaleRecord).alp : 0), 0);
  const bgClose = useBackdropClose(onClose);
  return (
    <div className="drill-bg" {...bgClose}>
      <aside className="drill" role="dialog" aria-label={t.title}>
        <header><div><div className="eyebrow">{t.sub ?? 'Behind this number'}</div><h2>{t.title}</h2>
          <p className="hint">{[t.sales.length && `${t.sales.length} sale${t.sales.length > 1 ? 's' : ''} · ${fmt$(alp)} ALP`, t.noSales.length && `${t.noSales.length} no-sale${t.noSales.length > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || 'Nothing here.'}</p></div>
          <button className="iconbtn" aria-label="Close" onClick={onClose}>✕</button></header>
        <div className="dlist">
          {items.map(({ key, kind, i, rec }) => {
            const w = rec!.who ?? who(rec!.contactId);
            const c = contactFor(d, { contactId: rec!.contactId, key: (kind === 'sold' ? 's' : 'n') + i, kind });
            const real = d.byId.has(rec!.contactId);
            const sale = kind === 'sold' ? rec as SaleRecord : null, ns = kind === 'presented' ? rec as NoSaleRecord : null;
            const phone = c?.phone || c?.backup || w.phone;
            return (
              <div className={`drow ${open === key ? 'on' : ''}`} key={key}>
                <button className="dhead" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                  <span className="dd">{mdShort.format(rec!.at)}</span>
                  <span className="dn2"><b>{w.first} {w.last}</b><small>{[w.company, w.list].filter(Boolean).join(' · ')}</small></span>
                  {sale ? <span className={`dv ${sale.alpType === 'Trial' ? 'c-trial' : 'c-sold'}`}><b>{fmt$(sale.alp)}</b><small>{sale.declined ? 'Declined' : sale.alpType}</small></span>
                    : <span className="dv c-pres"><b>No sale</b><small>{ns!.objections.join(', ') || '—'}</small></span>}
                </button>
                {open === key && (
                  <div className="dbody">
                    {sale && <SaleDetail d={d} sale={sale} c={c ?? null} real={real} onMail={teamRO ? undefined : onMail} />}
                    {ns && <p className="hint">{ns.reason || 'No reason written.'}{ns.followUp ? ` · follow up ${ns.followUp.slice(5).replace('-', '/')}` : ''}{ns.followUpNote ? ` (${ns.followUpNote})` : ''}</p>}
                    {teamRO ? <Owner id={rec!.contactId} sold={!!sale} /> : <>
                    <div className="dacts">
                      {real && <button className="btn primary" onClick={() => onDial(rec!.contactId)}>Open in dialer</button>}
                      {phone && <Reach id={rec!.contactId} phone={phone} first={w.first} onText={real ? onText : undefined} />}
                      {!real && <span className="hint">From the Production Desk: not on a calling list.</span>}
                    </div>
                    {c && <ChangeResult at={rec!.at} target={{ from: kind, index: i }} c={c} d={d} onResult={onResult} onDone={onClose} />}</>}
                    {sale && real && c && <SaleNotes d={d} c={c} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

/** One floating box that shows any [data-tip] under the pointer (or the last tapped one on a phone). */
/** The picked sale, open beside the ledger: the same facts and buttons as the side sheet. */
function SalePanel({ d, sale, i, who, onDial, onResult, onText, onMail }: { d: D; sale: SaleRecord; i: number; who: (id: string) => R.Who; onDial: (id: string) => void; onResult: OnResult; onText?: (id: string) => void; onMail?: OnMail }) {
  const ro = useContext(TeamView);
  const w = sale.who ?? who(sale.contactId);
  const c = contactFor(d, { contactId: sale.contactId, key: 's' + i, kind: 'sold' });
  const real = d.byId.has(sale.contactId);
  const phone = c?.phone || c?.backup || w.phone;
  return <section className="panel rp salepanel">
    <div className="eyebrow">{sale.alpType} sale · {mdShort.format(sale.at)}</div>
    <h3 className="spn">{w.first} {w.last}</h3>
    <p className="hint">{[w.company, w.list].filter(Boolean).join(' · ')}</p>
    <SaleDetail d={d} sale={sale} c={c ?? null} real={real} onMail={ro ? undefined : onMail} />
    {ro ? <Owner id={sale.contactId} sold /> : <>
    <div className="dacts">
      {phone && <Reach id={sale.contactId} phone={phone} first={w.first} onText={real ? onText : undefined} />}
      {real && <button className="linkish" onClick={() => onDial(sale.contactId)}>Open in dialer</button>}
      {!real && <span className="hint">From the Production Desk: not on a calling list.</span>}
    </div>
    {real && c && <SaleNotes d={d} c={c} />}
    {c && <details className="chg"><summary>Change this result</summary><ChangeResult at={sale.at} target={{ from: 'sold', index: i }} c={c} d={d} onResult={onResult} /></details>}
    </>}
  </section>;
}

/** A sale in the side sheet: the policy at a glance, the spouse's policy, and the after-sale paperwork (George, 2026-12-11). */
function SaleDetail({ d, sale, c, real, onMail }: { d: D; sale: SaleRecord; c: Contact | null; real: boolean; onMail?: OnMail }) {
  const teamRO = useContext(TeamView);
  const sp = sale.spouse ? null : d.sales.find(x => x.spouse && x.contactId === sale.contactId && x.at === sale.at);
  const prod = sale.prodMonth ? new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(Date.parse(`${sale.prodMonth}-15`)) : '';
  return <>
    <dl className="saledl">
      {sale.declined
        ? <><dt>ALP</dt><dd><b>$0</b> <span className="spill mini declined">Declined</span> <span className="hint">was {fmt$(sale.declined.alp)} {sale.alpType}, declined {mdShort.format(sale.declined.at)}</span></dd></>
        : sale.noProd
        ? <><dt>ALP</dt><dd><b>$0</b> {sale.alpType} <span className="spill mini nprod">No prod</span> <span className="hint">was {fmt$(sale.noProd.alp)}, not in production since {mdShort.format(sale.noProd.at)}</span></dd></>
        : <><dt>ALP</dt><dd className={sale.alpType === 'Trial' ? 'c-trial' : 'c-sold'}><b>{fmt$(sale.alp)}</b> {sale.alpType}</dd></>}
      <dt>Monthly</dt><dd>${sale.monthly.toFixed(2)}{sale.declined && <span className="hint"> was ${sale.declined.monthly.toFixed(2)}</span>}</dd>
      {sale.rated && <><dt>Rated</dt><dd>{ratedText(sale.rated.from, asWritten(sale))} <span className="hint">{mdShort.format(sale.rated.at)}</span></dd></>}
      {!!sale.wholeLife && <><dt>Whole life</dt><dd>{fmt$(sale.wholeLife)}</dd></>}
      {!!sale.adb && <><dt>ADB</dt><dd>{fmt$(sale.adb)}</dd></>}
      {sp && <><dt>Spouse</dt><dd>{sp.who?.first} · <b>{fmt$(sp.alp)}</b> {sp.declined ? 'Declined' : sp.alpType} · ${sp.monthly.toFixed(2)}/mo{sp.wholeLife ? ` · whole life ${fmt$(sp.wholeLife)}` : ''}</dd></>}
      {sale.email && <><dt>Email</dt><dd>{sale.email}</dd></>}
      {prod && <><dt>Counts for</dt><dd>{prod}</dd></>}
      {(sale.note || sale.calledInto) && <><dt>Sale note</dt><dd>{[sale.note, sale.calledInto && 'Called into'].filter(Boolean).join(' · ')}</dd></>}
    </dl>
    {c && onMail && <div className="dacts">
      <button className="btn primary" onClick={() => onMail(c, 'forms')}>Fill questionnaires</button>
      {real && <button className="btn" onClick={() => onMail(c, 'sale')}>Email policy summary</button>}
      <button className="btn" onClick={() => onMail(c, 'cv')}>Cash value</button></div>}
    {!teamRO && <div className="dacts">{sale.declined
      ? <button className="btn" onClick={() => d.setDeclined(sale, false)}>Not declined after all</button>
      : <button className="btn" data-tip="Underwriting said no. The sale stays in the list marked declined, and its ALP comes out of every total." onClick={() => d.setDeclined(sale, true)}>Declined</button>}
      {sale.declined ? null : sale.noProd
      ? <button className="btn" onClick={() => d.setNoProd(sale, false)}>Count it again</button>
      : <button className="btn" data-tip="The policy stays in force and the sale stays on record, but its ALP comes out of every production total." onClick={() => d.setNoProd(sale, true)}>No prod</button>}</div>}
  </>;
}

/** What we know about the client and the call notes leading up to the sale, newest first. */
function SaleNotes({ d, c }: { d: D; c: Contact }) {
  const last = lastCallNotes(c.notes), known = factsByTopic(c.profile, d.now);
  const hist = notesNewestFirst(c.notes).filter(l => !last || !l.includes(last.text)).slice(0, 8);
  if (!last && !known.length && !hist.length) return <p className="hint">No notes on this client yet.</p>;
  return <div className="salenotes">
    {last && <p className="blast"><b>Last call · {last.day}.</b> {last.text}</p>}
    {known.length > 0 && <><div className="eyebrow">What we know</div>
      <dl className="saledl">{known.map(g => <Fragment key={g.topic}><dt>{g.topic}</dt><dd>{g.items.map(f => f.fact).join(' · ')}</dd></Fragment>)}</dl></>}
    {hist.length > 0 && <div className="hist"><div className="eyebrow">Notes</div>
      {hist.map((l, i) => { const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/); return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>; })}</div>}
  </div>;
}

export function useTips() {
  useEffect(() => {
    const box = document.createElement('div');
    box.className = 'tipbox'; box.style.display = 'none'; document.body.appendChild(box);
    const show = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-tip]') as HTMLElement | null;
      if (!el || !el.dataset.tip) { box.style.display = 'none'; return; }
      box.textContent = el.dataset.tip; box.style.display = 'block';
      const w = box.offsetWidth, h = box.offsetHeight;
      box.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX - w / 2)) + 'px';
      box.style.top = (e.clientY - h - 14 < 8 ? e.clientY + 18 : e.clientY - h - 14) + 'px';
    };
    const hide = () => { box.style.display = 'none'; };
    document.addEventListener('pointermove', show); document.addEventListener('pointerdown', show); addEventListener('scroll', hide, true);
    return () => { document.removeEventListener('pointermove', show); document.removeEventListener('pointerdown', show); removeEventListener('scroll', hide, true); box.remove(); };
  }, []);
}

// ---------- Overview ----------
const dayRange=(from:number)=>({from,to:addDays(from,1,TZ),label:wdMd.format(from)});
const action=(onClick:()=>void)=>({role:'button',tabIndex:0,onClick,onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onClick();}}});
type Inspection=ReachFilter & {title:string; range?:R.Range; metric?:string; outcome?:string};
const Inspect=createContext<(request:Inspection)=>void>(()=>{});
function Activity({d,r,detail,close}:{d:D;r:R.Range;detail:Inspection;close:()=>void}){
  const [limit,setLimit]=useState(50);
  const agentName=useContext(AgentOf), team=useContext(TeamView);
  const records=useMemo(()=>{
    const books=detail.metric==='Scheduled'?R.realBookings(d.log):null;
    const shown=detail.metric==='Presented'?realPresentations(d.log):null;
    return d.log.filter(e=>{
      if(e.at<r.from||e.at>=r.to) return false;
      if(books) return books.has(e);
      if(shown) return shown.has(e);
      if(detail.metric==='Imported') return e.kind==='Import';
      if(e.kind!=='Tag') return false;
      if(detail.metric==='Connects') return e.reach;
      const kind=tagKind(e.tag);
      if(detail.metric==='No-shows') return kind==='noshow';
      return detail.outcome==='other' ? kind==='other'||kind==='given' :
        detail.outcome==='hungup' ? kind==='notInterested' : kind===detail.outcome;
    }).reverse();
  },[d.log,detail,r]);
  const matches=useMemo(()=>matchingContacts(d.log,r,detail,TZ),[detail,d.log,r]);
  // No answer is dials minus tagged results, so it lists the dials themselves (like Dials), not tagged records
  const events=detail.outcome || (detail.metric && detail.metric!=='Dials' && detail.metric!=='No answer');
  const count=events?records.length:matches.length;
  return <Dialog title={detail.title} onClose={close}>
    <p className="hint">{r.label} · {events ? count+' records' : count+' contacts · '+matches.reduce((n,x)=>n+x.dials,0)+' dials · '+matches.reduce((n,x)=>n+x.reached,0)+' reached'}</p>
    {detail.metric==='No answer' && <p>No answer is estimated from total dials minus tagged outcomes. These are all dials in the period.</p>}
    {!count ? <p>No matching activity in this period.</p> :
    <div className="tscroll activitySheet"><table className="qt"><thead><tr><th>Contact</th>{team && <th>Agent</th>}{events?<th>Time · {TZ_ABBR}{detail.metric==='Imported'?' · Count':''}</th>:<><th>Dials</th><th>Reached</th></>}</tr></thead>
    <tbody>{events ? records.slice(0,limit).map((e,i)=><tr key={i}><td>{team?'Record '+(i+1):[e.first,e.last].join(' ').trim()||'Unknown contact'}</td>{team&&<td>{agentName(e.contactId)}</td>}<td>{f({month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(e.at)}{detail.metric==='Imported'?' · '+e.count:''}</td></tr>)
      : matches.slice(0,limit).map((x,index)=><tr key={x.id}><td>{team?'Contact '+(index+1):x.name}</td>{team && <td>{agentName(x.id)}</td>}<td>{x.dials}</td><td>{x.reached}</td></tr>)}</tbody></table></div>}
    {count>limit && <button className="btn" onClick={()=>setLimit(limit+50)}>Show more</button>}
    <button className="btn" autoFocus onClick={close}>Close</button>
  </Dialog>;
}
function useMetric(r:R.Range,pick:Pick){
  const inspect=useContext(Inspect);
  return (metric:string, range=r)=> {
    if(metric==='Sold'||metric==='Sale ALP') pick(metric,x=>pAt(x)>=range.from&&pAt(x)<range.to&&(metric!=='Sold'||!x.spouse),null,range.label);
    else inspect({metric,title:metric,range});
  };
}
function Overview({ d, r, pick }: { d: D; r: R.Range; pick: Pick }) {
  const fu = R.funnel(d.log, d.sales, r);
  const alp = d.sales.filter(s => pAt(s) >= r.from && pAt(s) < r.to).reduce((a, s) => a + s.alp, 0);
  const metric=useMetric(r,pick), inspect=useContext(Inspect);
  const tips = useMemo(() => R.insights(d.log, d.sales, d.now, TZ, d.goal), [d.log, d.sales, d.now, d.goal]);
  const days = R.daily(d.log, d.sales, r.label === 'All time' ? { ...r, from: Math.max(r.from, addDays(d.now, -59, TZ)) } : r, TZ);
  const big = days.reduce((m, x) => (x.dials > m.dials ? x : m), days[0]);
  const weeks = R.presentedByWeek(d.log, d.sales, r, TZ).map(w => ({ ...w, f: R.funnel(d.log, d.sales, { from: w.from, to: w.to, label: '' }) }));
  const l7 = R.lastSeven(d.log, d.sales, d.now, TZ);
  const out = R.dialOutcomes(d.log, r);
  out.rows=out.rows.map(x=>x.key==="hungup"?{...x,label:"Hung up / Not interested"}:x);
  const answered = fu.presented + fu.noShows;
  const steps: [string, number, string][] = [['Dials', fu.dials, 'dials'], ['Connects', fu.connects, 'connects'], ['Scheduled', fu.scheduled, 'sched'], ['Presented', fu.presented, 'pres'], ['Sold', fu.sold, 'sold']];
  const drops = steps.slice(1).map((s, i) => ({ name: `${steps[i][0]} → ${s[0]}`, kept: R.pct(s[1], steps[i][1]) }));
  const worst = fu.dials ? drops.slice(1).filter((drop, i) => steps[i + 1][1] > 0 && drop.kept < 1)
    .sort((a, b) => a.kept - b.kept)[0] : undefined;
  return <>
    <div className="span2 kgrid">
      <Kpi onPick={()=>metric("Connects")} label="Dial → connect" value={pctTxt(fu.connects, fu.dials)} sub={`${fu.connects.toLocaleString()} connects of ${fu.dials.toLocaleString()} dials`} tone="c-connects" />
      <Kpi onPick={()=>metric("Scheduled")} label="Dial → scheduled" value={fu.dials ? (100 * fu.scheduled / fu.dials).toFixed(1) + '%' : '—'} sub={`${fu.scheduled} appointments set`} tone="c-sched" />
      <Kpi onPick={()=>metric("Presented")} label="Scheduled → presented" value={pctTxt(fu.presented, fu.scheduled)} sub={`${fu.presented} presented`} tone="c-pres" />
      <Kpi onPick={()=>metric("Sold")} label="Closing rate" value={pctTxt(fu.sold, fu.presented)} sub={`${fu.sold} sales from ${fu.presented} presentations`} tone="c-sold" />
      <Kpi onPick={()=>metric("No-shows")} label="No-shows" value={fu.noShows} sub="booked, did not show" />
      <Kpi onPick={()=>metric("No-shows")} label="No-show rate" value={pctTxt(fu.noShows, answered)} sub="of appointments answered" tone={R.pct(fu.noShows, answered) > .4 ? 'c-noshow' : ''} />
      <Kpi onPick={()=>metric("Dials")} label="Dials per sale" value={fu.sold ? Math.round(fu.dials / fu.sold) : '—'} sub={fu.dials ? `${fmt$(alp / fu.dials)} ALP per dial` : ''} />
      <Kpi onPick={()=>metric("Sale ALP")} label="ALP per sale" value={fu.sold ? fmt$(alp / fu.sold) : '—'} sub={`${fmt$(alp)} total`} tone="c-sold" />
    </div>
    <Panel title="Funnel" meta={`${r.label} · dial to sale`} foot={!fu.dials ? "Your funnel will take shape as you dial." : worst && <>Biggest drop · <b>{worst.name}</b> · only {Math.round(worst.kept * 100)}% make it through</>}>
      <Rows onPick={i=>metric(steps[i][0])} head={['Stage', 'Count', '', 'Kept']} rows={steps.map(([l, n, h], i) => ({ label: l, n: n.toLocaleString(), frac: R.pct(n, fu.dials) ** .35, hue: h as never,
        right: i ? pctTxt(n, steps[i - 1][1]) : '', tip: `${l}: ${n.toLocaleString()}` }))} />
    </Panel>
    <Panel title="What the numbers say" meta="All-time calling patterns · current production goal" className="insights">
      <ol>{tips.map((t, i) => <li key={i}><b>{i + 1}</b><p>{t}</p></li>)}</ol>
      {!tips.length && <p className="hint">Needs a few more days of dialing.</p>}
    </Panel>

    <Panel span={2} title="Daily production" meta={<Legend items={[['dials', 'Dials'], ['connects', 'Connects']]} />}
      foot={big && big.dials > 0 && <>Biggest dial day · <b>{mdShort.format(big.day)}</b> · {big.dials} dials</>}>
      <Columns height={170} labelEvery={Math.ceil(days.length / 8)} onPick={i=>inspect({title:"Daily production",range:dayRange(days[i].day)})} cols={days.map(x => ({
        label: String(parts(x.day, TZ).d), tip: `${wdMd.format(x.day)}: ${x.dials} dials, ${x.connects} connects (${pctTxt(x.connects, x.dials)})`,
        on: startOfDay(d.now, TZ) === x.day,
        bars: [{ v: x.dials, hue: 'dials' }, { v: x.connects, hue: 'connects' }] }))} />
    </Panel>
    <Panel title="Conversion trend" meta={<Legend items={[['connects', 'Connect %'], ['sold', 'Close %']]} />}>
      <div className="trend">
        <div className="tr hd"><span>Week</span><span /><span>Rate</span><span>Dials</span></div>
        {weeks.map(w => {
          const c = R.pct(w.f.connects, w.f.dials), k = R.pct(w.sold, w.presented);
          return (
            <div className="tr" key={w.from} {...action(()=>inspect({title:"Weekly reach",range:{from:w.from,to:w.to,label:wkLabel(w.from,w.to)}}))}>
              <span>{wkLabel(w.from, w.to)}</span>
              <span className="pair"><i className="connects" style={{ width: c * 100 + '%' }} data-tip={`Connect rate ${pctTxt(w.f.connects, w.f.dials)}`} /><i className="sold" style={{ width: k * 100 + '%' }} data-tip={`Close rate ${pctTxt(w.sold, w.presented)} (${w.sold} of ${w.presented})`} /></span>
              <span className="rates"><b className="c-connects">{pctTxt(w.f.connects, w.f.dials)}</b><b className="c-sold">{pctTxt(w.sold, w.presented)}</b></span>
              <span className="n">{w.f.dials}</span>
            </div>
          );
        })}
      </div>
    </Panel>
    <Panel title="Last 7 days vs the 7 before" meta={`${mdShort.format(l7.from)} – ${mdShort.format(l7.to)}`}
      foot={<>Connect rate {pctTxt(l7.now.connects, l7.now.dials)} (was {pctTxt(l7.before.connects, l7.before.dials)}) · Close rate {pctTxt(l7.now.sold, l7.now.presented)} (was {pctTxt(l7.before.sold, l7.before.presented)})</>}>
      <div className="vs">
        <div className="vr hd"><span /><span>Last 7</span><span>Before</span><span>Change</span></div>
        {([['Dials', 'dials'], ['Connects', 'connects'], ['Scheduled', 'scheduled'], ['Presented', 'presented'], ['Sold', 'sold'], ['Sale ALP', 'alp']] as const).map(([l, k]) => (
          <div className="vr" key={k}><span>{l}</span><b {...action(()=>metric(l,{from:l7.from,to:l7.to+1,label:"Last 7 days"}))}>{k === 'alp' ? fmt$(l7.now[k]) : l7.now[k].toLocaleString()}</b><span className="muted" {...action(()=>metric(l,{from:addDays(l7.from,-7,TZ),to:l7.from,label:"Previous 7 days"}))}>{k === 'alp' ? fmt$(l7.before[k]) : l7.before[k].toLocaleString()}</span><Delta now={l7.now[k]} before={l7.before[k]} /></div>
        ))}
      </div>
    </Panel>

    <Panel span={2} title="Where the dials went" meta={`${out.dials.toLocaleString()} dials · ${r.label}`}
      foot={<>{pctTxt(fu.connects, fu.dials)} of dials reach a person. Of those {fu.connects} people, {out.rows[0].count} booked, {out.rows[2].count} asked for a callback and {out.rows[4].count} hung up or were not interested.</>}>
      <Split onPick={label=>{const outcome=out.rows.find(x=>x.label===label)?.key;inspect(outcome==="noanswer"?{title:label,metric:"No answer"}:{title:label,outcome});}} parts={out.rows.map(x => ({ label: x.label, count: x.count, cls: 'o-' + x.key }))} />
      <div className="olist">{out.rows.map(x => <span key={x.key} {...action(()=>inspect(x.key==="noanswer"?{title:x.label,metric:"No answer"}:{title:x.label,outcome:x.key}))}><i className={`sw o-${x.key}`} />{x.label}<b>{x.count.toLocaleString()}</b><em>{pctTxt(x.count, out.dials)}</em></span>)}</div>
    </Panel>
    <ReachByDialPanel d={d} r={r} span={2} />
  </>;
}

function ReachByDialPanel({ d, r, span = 1 }: { d: D; r: R.Range; span?: number }) {
  const inspect=useContext(Inspect);
  const b = reachByDial(d.log.filter(e => e.at >= r.from && e.at < r.to));
  const best = b.filter(x => x.dials >= MIN).reduce<typeof b[0] | null>((m, x) => (!m || rate(x) > rate(m) ? x : m), null);
  return (
    <Panel span={span} title="Reach by dial number" meta="Dials 1 to 10 on their own"
      foot={best && <>Hottest · <b>dial {best.label}</b> · {pctTxt(best.reached, best.dials)} reached. Grey bars have fewer than {MIN} dials.</>}>
      <Columns onPick={i=>inspect({title:"Dial "+b[i].label,attempt:i+1,cap:11})} height={140} max={1} showValues={false} cols={b.map(x => ({ label: x.label, sub: x.dials ? pctTxt(x.reached, x.dials) : '', dim: x.dials < MIN,
        tip: `Dial ${x.label}: ${x.reached} reached of ${x.dials} (${pctTxt(x.reached, x.dials)})`,
        bars: [{ v: rate(x), hue: x.dials < MIN ? 'muted' : 'connects' }] }))} />
    </Panel>
  );
}

// ---------- Sales ----------
function Sales({ d, who, all, live, pick, onDial, onResult, onText, onMail }: { d: D; who: (id: string) => R.Who; all: R.Range; live?: boolean; pick: Pick; onDial: (id: string) => void; onResult: OnResult; onText?: (id: string) => void; onMail?: OnMail }) {
  const s = R.salesSummary(d.sales, d.log, d.now, TZ, d.goal);
  const teamView = useContext(TeamView);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { setShowAll(false); setSelKey(null); }, [all.from, all.to]);
  const [editGoal, setEditGoal] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [selKey, setSelKey] = useState<string | null>(null);
  const liveMonth = live ?? (all.from === s.month.from && all.to === s.month.to);
  const list0 = R.salesIn(d.sales, all, who);
  const sum = (type: string) => list0.reduce((n, x) => n + (x.alpType === type ? x.alp : 0), 0);
  const standard = sum('Standard'), trial = sum('Trial');
  const { sorted: list, th } = useSort(list0, { at: x => x.at, name: x => `${x.who.last} ${x.who.first}`, phone: x => x.who.phone, co: x => x.who.company,
    alp: x => x.alp, monthly: x => x.monthly, type: x => (x.declined ? 'Declined' : x.alpType), wl: x => x.wholeLife || null, adb: x => x.adb || null, email: x => x.email, note: x => x.note });
  const monthSales = R.salesIn(d.sales, s.month, who);
  const top = [...monthSales].sort((a, b) => b.alp - a.alp).slice(0, 8);
  const src = R.salesBySource(d.sales, who);
  const cum = R.cumulative(d.sales, d.now, TZ, d.goal);
  const byWd = R.salesByWeekday(d.sales, TZ), byT = R.salesByTime(d.sales, TZ);
  const bestWd = byWd.reduce((m, x) => (x.count > m.count ? x : m), byWd[0]);
  const bestT = byT.reduce((m, x) => (x.count > m.count ? x : m), byT[0]);
  const bestDay = cum.reduce((m, x) => (x.std + x.trial > m.std + m.trial ? x : m), cum[0]);
  const goalPct = R.pct(s.alp, s.goal);
  const inMonth = (x: SaleRecord) => pAt(x) >= s.month.from && pAt(x) < s.month.to;
  const dayAt = (n: number) => addDays(s.month.from, n - 1, TZ);
  const one = (x: R.SaleView) => pick(`${x.who.first} ${x.who.last}`, y => y.at === x.at && y.contactId === x.contactId, null, `${x.alpType} sale · ${mdShort.format(x.at)}`);
  const saveGoal = () => { const g = Number(String(editGoal).replace(/[$,\s]/g, '')); if (g > 0) d.setGoal(Math.round(g)); setEditGoal(null); };
  const keyOf = (x: SaleRecord) => `${x.at}|${x.contactId}|${x.spouse ? 1 : 0}`;
  const shown = showAll ? list : list.slice(0, 12);
  const sel = list.find(x => keyOf(x) === selKey) ?? shown[0];
  const selIdx = sel ? d.sales.findIndex(y => keyOf(y) === keyOf(sel)) : -1;
  const typeCls = (x: { alpType: string }) => (x.alpType === 'Trial' ? 'c-trial' : 'c-sold');
  // Layout A (George, 2026-12-11): the month and its goal on top, a short ledger with the picked sale open beside it, charts below
  return <>
    {adding && <OutsideSaleForm now={d.now} onClose={() => setAdding(false)} onSave={d.addOutsideSale} />}
    {!liveMonth ? <div className="span4 kgrid">
      <Kpi onPick={()=>pick("Sale ALP",x=>pAt(x)>=all.from && pAt(x)<all.to,null,all.label)} label="ALP" value={fmt$(standard + trial)} sub={all.label} />
      <Kpi onPick={()=>pick("Standard",x=>pAt(x)>=all.from && pAt(x)<all.to && x.alpType==="Standard",null,all.label)} label="Standard" value={fmt$(standard)} sub={all.label} />
      <Kpi onPick={()=>pick("Trial",x=>pAt(x)>=all.from && pAt(x)<all.to && x.alpType==="Trial",null,all.label)} label="Trial" value={fmt$(trial)} sub={all.label} />
      <Kpi onPick={()=>pick("Sales",x=>pAt(x)>=all.from && pAt(x)<all.to && !x.spouse,null,all.label)} label="Sales" value={list0.filter(x => !x.spouse).length} sub={all.label} />
    </div> : <><Panel span={2} className="goalp" title={`${s.month.label} ALP`} meta={teamView ? <span className="muted">Team goal {fmt$(s.goal)}</span> : editGoal == null
      ? <button className="linkish goal" onClick={() => setEditGoal(String(s.goal))}>Monthly goal {fmt$(s.goal)} ✎</button>
      : <span className="goaled"><input autoFocus inputMode="decimal" value={editGoal} onChange={e => setEditGoal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveGoal(); if (e.key === 'Escape') setEditGoal(null); }} /><button className="btn sm" onClick={saveGoal}>Save</button></span>}>
      <div className="bigrow"><b className="c-sold herob" {...action(()=>pick(s.month.label,inMonth))}>{fmt$(s.alp)}</b><b className="c-dials">{Math.round(goalPct * 100)}%</b></div>
      <div className="meter split"><i className="sold" style={{ width: Math.min(R.pct(s.standard.alp, s.goal), 1) * 100 + '%' }} /><i className="trial" style={{ width: Math.min(R.pct(s.trial.alp, s.goal), Math.max(0, 1 - R.pct(s.standard.alp, s.goal))) * 100 + '%' }} /><span className="pacemark" style={{ left: `${100 * s.dayNo / s.daysIn}%` }} title="Even pace for today" /></div>
      <div className="mrow"><span>
        <button className="linkish c-sold" disabled={!s.standard.count} onClick={() => pick(`Standard sales · ${s.month.label}`, x => inMonth(x) && x.alpType === 'Standard')}><b>{fmt$(s.standard.alp)}</b> Standard</button> ·{' '}
        <button className="linkish c-trial" disabled={!s.trial.count} onClick={() => pick(`Trial sales · ${s.month.label}`, x => inMonth(x) && x.alpType === 'Trial')}><b>{fmt$(s.trial.alp)}</b> Trial</button></span>
        <span>{s.toGo > 0 ? <>{fmt$(s.toGo)} to go · {fmt$(s.perDayNeeded)}/day needed · </> : 'Goal reached · '}on pace for <b>{fmt$(s.pace)}</b></span></div>
    </Panel>
    <div className="span2 kgrid k2">
      <Kpi onPick={()=>pick("Sales",x=>pAt(x)>=s.month.from && pAt(x)<s.month.to && !x.spouse,null,s.month.label)} label={`Sales · ${s.month.label} (live)`} value={s.count} sub={`${s.today.count} today · ${s.allTime} all time`} />
      <Kpi onPick={()=>pick("Average ALP",x=>pAt(x)>=s.month.from && pAt(x)<s.month.to,null,s.month.label+" · Total ALP divided by "+s.count+" primary sales")} label="Avg ALP per sale" value={s.count ? fmt$(s.avg) : '—'} sub={`Biggest ${fmt$(s.biggest)}`} />
      <Kpi onPick={()=>pick("Closed sales",x=>pAt(x)>=s.month.from && pAt(x)<s.month.to && !x.spouse,null,s.month.label)} label="Close rate" value={pctTxt(s.count, s.presented)} sub={`${s.count} sold of ${s.presented} presented`} tone="c-dials" />
      <Kpi onPick={()=>pick("Monthly premium",x=>pAt(x)>=s.month.from && pAt(x)<s.month.to,null,s.month.label)} label="Monthly premium" value={fmt$(s.monthly)} sub={`${fmt$(s.today.alp)} ALP written today`} tone="c-sold" />
    </div></>}

    <div className="span4 ledgerwrap">
      <Panel title={liveMonth ? 'Latest sales' : `Sales · ${all.label}`} meta={<span className="lsmeta">{Math.min(shown.length, list.length)} of {list.length}
        {!teamView && <button className="btn sm primary" onClick={() => setAdding(true)} title="A sale from a company contact, referral or other source">+ Add a sale</button>}</span>}
        foot={<><button className="linkish" onClick={() => setShowAll(v => !v)}>{showAll ? 'Show the latest 12' : `Show all ${list.length}`}</button>
          <button className="linkish" onClick={() => saveText('sales.csv', salesCsv(list))} title="Every column: phone, whole life, ADB, email, notes">Export CSV</button></>}>
        <div className="tscroll">
          <table className="rt ledger">
            <thead><tr>{th('at', 'Date', '', -1)}{th('name', 'Client')}{th('alp', 'ALP', 'r')}{th('type', 'Type')}{th('monthly', 'Monthly', 'r')}</tr></thead>
            <tbody>{shown.map(x => (
              <tr key={keyOf(x)} className={`pick ${sel && keyOf(sel) === keyOf(x) ? 'sel' : ''}`} onClick={() => setSelKey(keyOf(x))}>
                <td className="c-dials">{mdShort.format(x.at)}</td>
                <td className="who"><b>{x.who.first} {x.who.last}</b>{x.spouse && <span className="spill teal mini" title="Spouse on the same application: same sale, their own policy">Spouse</span>}{x.source && <span className="spill violet mini">{SOURCE_LABEL[x.source]}</span>}{x.prodMonth && <span className="spill amber mini" title="Counts for another production month">Counts for {new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(Date.parse(`${x.prodMonth}-15`))}</span>}
                  <small>{[x.who.company, x.who.list].filter(Boolean).join(' · ')}</small></td>
                <td className={`r num ${x.noProd || x.declined ? '' : typeCls(x)}`}>{x.declined ? <span className="nprodamt" title="Declined: not in any total"><s>{fmt$(x.declined.alp)}</s></span> : x.noProd ? <span className="nprodamt" title="No prod: not in production totals"><s>{fmt$(x.noProd.alp)}</s> <span className="spill mini nprod">No prod</span></span> : <b>{fmt$(x.alp)}</b>}</td>
                <td>{x.declined ? <span className="tpill d">Declined</span> : <span className={`tpill ${x.alpType === 'Trial' ? 't' : 's'}`}>{x.alpType}</span>}{x.rated && <span className="spill mini amber" title={`Rated: ${ratedText(x.rated.from, asWritten(x))}`}>Rated</span>}</td>
                <td className="r num muted">${x.monthly.toFixed(2)}</td></tr>
            ))}</tbody>
          </table>
          {!list.length && <p className="hint pad16">No sales yet.</p>}
        </div>
      </Panel>
      {sel && selIdx >= 0 && <SalePanel key={keyOf(sel)} d={d} sale={d.sales[selIdx]} i={selIdx} who={who} onDial={onDial} onResult={onResult} onText={onText} onMail={onMail} />}
    </div>

    {liveMonth && <><Panel span={2} title="Cumulative ALP" meta={<span className="goalkey">- - - Goal {fmt$(s.goal)}</span>}
      foot={<span className={s.aheadOfPace >= 0 ? 'up' : 'down'}>{s.aheadOfPace >= 0 ? '▲' : '▼'} {fmt$(Math.abs(s.aheadOfPace))} {s.aheadOfPace >= 0 ? 'ahead of' : 'behind'} goal pace</span>}>
      <div className="goalwrap">
        <Columns height={170} labelEvery={7} max={Math.max(s.goal, s.alp)} onPick={i => pick(mdShort.format(dayAt(cum[i].day)), x => pAt(x)>=s.month.from && pAt(x)<Math.min(s.month.to,addDays(dayAt(cum[i].day),1,TZ)), null, `${fmt$(cum[i].total ?? 0)} written by the end of the day`)} cols={cum.map(x => ({ label: String(x.date), on: x.day === s.dayNo,
          tip: x.total == null ? `${mdShort.format(dayAt(x.day))}: still to come · goal pace ${fmt$(x.goalPace)}` : `${mdShort.format(dayAt(x.day))}: ${fmt$(x.total)} so far · goal pace ${fmt$(x.goalPace)}`,
          bars: [{ v: x.total ?? 0, hue: 'dials' }] }))} />
        <svg className="paceline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="100" x2="100" y2={100 - 100 * s.goal / Math.max(s.goal, s.alp)} /></svg>
      </div>
    </Panel>
    <Panel span={2} title="ALP by day" meta={<Legend items={[['sold', 'Standard'], ['trial', 'Trial']]} />}
      foot={bestDay && bestDay.std + bestDay.trial > 0 && <>Best day · <b>{mdShort.format(dayAt(bestDay.day))}</b> · {fmt$(bestDay.std + bestDay.trial)}</>}>
      <Columns height={170} labelEvery={7} stacked onPick={i => pick(mdShort.format(dayAt(cum[i].day)), x => dayOf(pAt(x)) === dayAt(cum[i].day), null, 'Sales that day')} cols={cum.map(x => ({ label: String(x.date), on: x.day === s.dayNo,
        tip: `${mdShort.format(dayAt(x.day))}: ${fmt$(x.std + x.trial)}` + (x.trial ? ` (trial ${fmt$(x.trial)})` : ''),
        bars: [{ v: x.std, hue: 'sold' }, { v: x.trial, hue: 'trial' }] }))} />
    </Panel></>}
    <Panel span={2} title="Sales by weekday" meta="All time" foot={bestWd.count > 0 && <>Best day · <b>{bestWd.label}</b> · {bestWd.count} sales</>}>
      <Columns height={150} showValues onPick={i => pick(`Sales on ${R.WEEKDAYS[i]}`, x => wdOf(x.at) === i, null, 'All time')} cols={byWd.map(x => ({ label: x.label, sub: x.alp ? fmtK(x.alp) : '', tip: `${x.label}: ${x.count} sales, ${fmt$(x.alp)}`,
        bars: [{ v: x.count, hue: x.count === bestWd.count && x.count > 0 ? 'pres' : 'sched' }] }))} />
    </Panel>
    <Panel span={2} title="Sales by time of day" meta="Eastern · all time" foot={bestT.count > 0 && <>Most sales close · <b>{bestT.label}</b> · {bestT.count} sales</>}>
      <Columns height={150} showValues onPick={i => pick(`Sales at ${R.TIME_BLOCKS[i][2]}`, x => { const h = parts(x.at, TZ).h; return h >= R.TIME_BLOCKS[i][0] && h < R.TIME_BLOCKS[i][1]; }, null, 'Eastern · all time')} cols={byT.map(x => ({ label: x.label, sub: x.alp ? fmtK(x.alp) : '', tip: `${x.label}: ${x.count} sales, ${fmt$(x.alp)}`,
        bars: [{ v: x.count, hue: x.count === bestT.count && x.count > 0 ? 'pres' : 'trial' }] }))} />
    </Panel>
    {liveMonth && <Panel span={2} title="Biggest sales this month" meta={s.month.label} foot={s.count > 0 && <>Average sale · <b>{fmt$(s.avg)}</b> · Top sale is {pctTxt(s.biggest, s.alp)} of the month</>}>
      <div className="rank">{top.map((x, i) => (
        <div className="rk pick" key={i} role="button" tabIndex={0} onClick={() => one(x)} onKeyDown={e => { if (e.key === 'Enter') one(x); }} data-tip={`${x.who.first} ${x.who.last}: ${x.alpType} ${fmt$(x.alp)}`}><span className="muted">{i + 1}</span><span>{x.who.first} {x.who.last}</span>
          <span className="track"><i className={x.alpType === 'Trial' ? 'trial' : 'sold'} style={{ width: R.pct(x.alp, top[0].alp) * 100 + '%' }} /></span><b className="num">{fmt$(x.alp)}</b></div>
      ))}</div>
    </Panel>}
    <Panel span={2} title="Where the sales come from" meta="ALP by list · all time" foot={src[0] && <>Top source · <b>{src[0].label}</b> · {pctTxt(src[0].alp, src.reduce((a, x) => a + x.alp, 0))} of all ALP</>}>
      <Rows head={['List', 'Sales', '', 'ALP']} hue="dials" onPick={i => pick(`Sales from ${src[i].label}`, x => (who(x.contactId).list || '(none)') === src[i].label, null, 'All time')} rows={src.map(x => ({ label: x.label, n: x.count, frac: R.pct(x.alp, src[0].alp), right: fmt$(x.alp) }))} />
    </Panel>
  </>;
}

function salesCsv(list: R.SaleView[]) {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Date', 'First', 'Last', 'Phone', 'Union / Company', 'List', 'ALP', 'Monthly Premium', 'ALP Type', 'Whole Life', 'ADB', 'Email', 'Notes', 'Called into', 'No prod (ALP before)', 'Declined (ALP before)', 'Rated from'];
  return [head, ...list.map(x => [new Date(x.at).toISOString(), x.who.first, x.who.last, x.who.phone, x.who.company, x.who.list, x.alp, x.monthly, x.alpType, x.wholeLife, x.adb, x.email, x.note, x.calledInto ? 'Yes' : '', x.noProd ? x.noProd.alp : '', x.declined ? x.declined.alp : '', x.rated ? ratedText(x.rated.from, asWritten(x)) : ''])]
    .map(r => r.map(q).join(',')).join('\n');
}

// ---------- Presentations ----------
function Presentations({ d, r, who, pick }: { d: D; r: R.Range; who: (id: string) => R.Who; pick: Pick }) {
  const fu = R.funnel(d.log, d.sales, r);
  const weeks = R.presentedByWeek(d.log, d.sales, r, TZ);
  const metric=useMetric(r,pick);
  const ob = R.objections(d.noSales, r);
  const top = ob.rows.reduce((m, x) => (x.count > m.count ? x : m), ob.rows[0]);
  const recent = d.noSales.filter(n => n.at >= r.from && n.at < r.to).sort((a, b) => b.at - a.at).slice(0, 12);
  const fups0 = R.followUps(d.noSales, d.now, TZ);
  const { sorted: recentS, th: rth } = useSort(recent, { at: n => n.at, name: n => `${who(n.contactId).last} ${who(n.contactId).first}`, obj: n => n.objections.join(', ') });
  const { sorted: fups, th: fth } = useSort(fups0, { due: n => n.due, name: n => `${who(n.contactId).last} ${who(n.contactId).first}`, phone: n => who(n.contactId).phone,
    obj: n => n.objections.join(', '), note: n => n.followUpNote || n.reason });
  const wkStart = addDays(startOfDay(d.now, TZ), -((parts(d.now, TZ).wd + 6) % 7), TZ);
  const week = Array.from({ length: 7 }, (_, i) => {
    const a = addDays(wkStart, i, TZ), b = addDays(a, 1, TZ);
    const sold = d.sales.filter(s => !s.spouse && pAt(s) >= a && pAt(s) < b).length;
    const pres = d.log.filter(e => e.at >= a && e.at < b && e.kind === 'Tag' && /^(PRESENTED|SOLD)/.test(e.tag)).length;
    return { a, sold, no: Math.max(pres - sold, 0), future: a > d.now };
  });
  const wk = week.reduce((m, x) => ({ sold: m.sold + x.sold, no: m.no + x.no }), { sold: 0, no: 0 });
  const wkAlp = d.sales.filter(s => pAt(s) >= wkStart).reduce((a, s) => a + s.alp, 0);
  const steps: [string, number, string][] = [['Dials', fu.dials, 'dials'], ['Connects', fu.connects, 'connects'], ['Scheduled', fu.scheduled, 'sched'], ['Presented', fu.presented, 'pres'], ['Sold', fu.sold, 'sold']];
  const alp = d.sales.filter(s => pAt(s) >= r.from && pAt(s) < r.to).reduce((a, s) => a + s.alp, 0);
  const inR = (x: { at: number }) => x.at >= r.from && x.at < r.to;
  const [objSel, setObjSel] = useState<number | null>(null);
  const oneNs = (n: NoSaleRecord) => { const w = who(n.contactId); pick(`${w.first} ${w.last}`, null, y => y === n, `No sale · ${mdShort.format(n.at)}`); };
  return <>
    <Panel span={2} title="Production funnel" meta={`${r.label} · conversion from the step before`}
      foot={<>1 sale per {fu.sold ? Math.round(fu.dials / fu.sold) : '—'} dials · {fu.presented ? fmt$(alp / fu.presented) : '—'} ALP per presentation · {fu.dials ? fmt$(alp / fu.dials) : '—'} per dial</>}>
      <div className="pfun">{steps.map(([l, n, h], i) => (
        <div className="pf" key={l} {...action(()=>metric(l))}><span className={i === 4 ? 'c-sold' : ''}>{l}</span><b>{n.toLocaleString()}</b>
          <span className="track"><i className={h} style={{ width: (i ? R.pct(n, steps[i - 1][1]) : 1) * 100 + '%' }} /></span><em className={`c-${h}`}>{i ? pctTxt(n, steps[i - 1][1]) : ''}</em></div>
      ))}</div>
    </Panel>
    <Panel span={2} title="Presented vs sold" meta={<Legend items={[['sched', 'Presented'], ['sold', 'Sold']]} />}>
      <div className="trend pv">
        <div className="tr hd"><span>Week</span><span /><span>Count</span><span>Close</span></div>
        {weeks.map(w => {
          const mx = Math.max(1, ...weeks.map(x => x.presented));
          return (
            <div className="tr pick" key={w.from} {...action(() => pick(`Week of ${wkLabel(w.from, w.to)}`, x => pAt(x) >= w.from && pAt(x) < w.to, x => x.at >= w.from && x.at < w.to, 'Presentations that week'))}><span>{wkLabel(w.from, w.to)}</span>
              <span className="pair"><i className="sched" style={{ width: 100 * w.presented / mx + '%' }} data-tip={`${w.presented} presented`} /><i className="sold" style={{ width: 100 * w.sold / mx + '%' }} data-tip={`${w.sold} sold`} /></span>
              <span className="rates"><b className="c-sched">{w.presented}</b><b className="c-sold">{w.sold}</b></span><span className="n big">{pctTxt(w.sold, w.presented)}</span></div>
          );
        })}
      </div>
    </Panel>
    <Panel span={2} title="What is costing you the sale" meta={`${ob.logged} no-sales logged`} foot={top && top.count > 0 && <>Top objection · <b>{top.label}</b></>}>
      <Donut total={ob.logged} sel={objSel} onPick={i => { setObjSel(i); pick(ob.rows[i].label, null, n => inR(n) && n.objections.includes(ob.rows[i].label), `Objection · ${r.label}`); }} rows={ob.rows.map((x, i) => ({ ...x, slot: i + 1 }))} center={<><b>{ob.logged}</b><span>no-sales</span></>} />
    </Panel>
    <Panel span={2} title="Presentations this week" meta={`${mdShort.format(wkStart)} – ${mdShort.format(addDays(wkStart, 6, TZ))}`}
      foot={<>{wk.sold + wk.no} presented · {wk.sold} sold · {pctTxt(wk.sold, wk.sold + wk.no)} close · {fmt$(wkAlp)} ALP</>}>
      <Columns height={150} stacked showValues max={Math.max(3, ...week.map(x => x.sold + x.no))} onPick={i => pick(wdMd.format(week[i].a), x => dayOf(pAt(x)) === week[i].a, x => dayOf(x.at) === week[i].a, 'Presentations that day')} cols={week.map(x => ({ label: f({ weekday: 'short' }).format(x.a), on: startOfDay(d.now, TZ) === x.a,
        sub: x.future ? '–' : `${x.sold} of ${x.sold + x.no}`, tip: `${wdMd.format(x.a)}: ${x.sold} sold, ${x.no} no sale`,
        bars: [{ v: x.sold, hue: 'sold' }, { v: x.no, hue: 'noshow' }] }))} />
      <Legend items={[['sold', 'Sale'], ['noshow', 'No sale']]} />
    </Panel>
    <Panel span={2} title="Recent no-sales" meta={`${recent.length} shown`} foot="Every no-sale, with its follow-up date and notes, is on the contact's history too.">
      <div className="tscroll"><table className="rt">
        <thead><tr>{rth('at', 'Date', '', -1)}{rth('name', 'Client')}{rth('obj', 'What stopped it')}</tr></thead>
        <tbody>{recentS.map((n, i) => { const w = who(n.contactId); return (
          <tr key={i} className="pick" onClick={() => oneNs(n)}><td className="c-dials">{mdShort.format(n.at)}</td><td><b>{w.first} {w.last}</b></td><td><span className="c-pres">{n.objections.join(', ')}</span>{n.reason && <span className="muted"> · {n.reason}</span>}</td></tr>); })}</tbody>
      </table>{!recent.length && <p className="hint pad16">No no-sales in this range.</p>}</div>
    </Panel>
    <Panel span={2} title="Follow-ups due" meta="From no-sale forms · soonest first">
      <div className="tscroll"><table className="rt">
        <thead><tr>{fth('due', 'Date')}{fth('name', 'Client')}{fth('phone', 'Phone')}{fth('obj', 'Objections')}{fth('note', 'Notes')}</tr></thead>
        <tbody>{fups.map((n, i) => { const w = who(n.contactId); const late = n.due < startOfDay(d.now, TZ); return (
          <tr key={i} className="pick" onClick={() => oneNs(d.noSales.find(y => y.at === n.at && y.contactId === n.contactId)!)}><td className={late ? 'c-noshow' : 'c-dials'}>{wdMd.format(n.due)}{late ? ' · late' : ''}</td><td><b>{w.first} {w.last}</b></td><td className="muted num">{w.phone}</td>
            <td className="c-pres">{n.objections.join(', ')}</td><td className="muted">{n.followUpNote || n.reason}</td></tr>); })}</tbody>
      </table>{!fups.length && <p className="hint pad16">No follow-ups due.</p>}</div>
    </Panel>
  </>;
}

// ---------- When & where to dial ----------
function Dialing({ d, r }: { d: D; r: R.Range }) {
  const inspect=useContext(Inspect);
  const fu = R.funnel(d.log, d.sales, r);
  const hrs = R.reachByHour(d.log, r, TZ), wds = R.reachByWeekday(d.log, r, TZ), lists = R.reachByList(d.log, r).filter(x => x.dials > 0);
  const dn = R.reachByDialNo(d.log, r), [fr, rt] = R.freshVsRetry(d.log, r), grid = R.heatmap(d.log, r, TZ);
  const bad = R.dialOutcomes(d.log, r).rows.find(x => x.key === 'bad')!.count;
  const best = <T extends R.Bucket>(a: T[]) => a.filter(x => x.dials >= MIN).reduce<T | null>((m, x) => (!m || rate(x) > rate(m) ? x : m), null);
  const bh = best(hrs), bw = best(wds), bd = best(dn);
  const cells = grid.flat(), bc = cells.filter(c => c.dials >= 10).reduce<R.Bucket | null>((m, x) => (!m || rate(x) > rate(m) ? x : m), null);
  const maxRate = Math.max(.01, ...cells.filter(c => c.dials >= 10).map(rate));
  const maxHr = Math.max(...hrs.map(rate), .01), maxWd = Math.max(...wds.map(rate), .01), maxL = Math.max(...lists.map(rate), .01), maxDn = Math.max(...dn.map(rate), .01);
  return <>
    <Panel title="Reach rate" meta={`${r.label} · reached ÷ dials`}>
      <b className="herob c-connects" {...action(()=>inspect({title:"Reach rate"}))}>{pctTxt(fu.connects, fu.dials)}</b>
      <p className="muted">{fu.connects.toLocaleString()} reached of {fu.dials.toLocaleString()} dials</p>
      <div className="kv"><span>Bad numbers</span><b>{bad}</b><span>First dials</span><b>{fr.dials.toLocaleString()}</b><span>Retry dials</span><b>{rt.dials.toLocaleString()}</b></div>
    </Panel>
    <Panel title="Fresh vs retry" meta="Reach rate">
      {[fr, rt].map((x, i) => <div className="fvr" key={x.key} {...action(()=>inspect({title:x.label,attempt:i+1,cap:2}))}><div><span>{x.label}</span><b className="c-connects">{pctTxt(x.reached, x.dials)}</b></div>
        <div className="track"><i className={i ? 'connects' : 'dials'} style={{ width: rate(x) / Math.max(rate(fr), rate(rt), .01) * 100 + '%' }} data-tip={`${x.reached} of ${x.dials}`} /></div></div>)}
      <p className="muted small">{rate(rt) > rate(fr) * 1.2 ? `Retries are reaching noticeably more people (${pctTxt(rt.reached, rt.dials)} vs ${pctTxt(fr.reached, fr.dials)}). Work retries before fresh.` : 'Fresh and retry reach about the same share.'}</p>
    </Panel>
    <Panel title="By dial number" meta="Reach rate" foot={bd && <>Hottest · <b>{bd.label}</b></>}>
      <Rows onPick={i=>inspect({title:dn[i].label,attempt:i+1,cap:5})} rows={dn.map(x => ({ label: x.label, frac: rate(x) / maxDn, right: pctTxt(x.reached, x.dials), dim: x.dials < MIN, hue: 'connects', tip: `${x.reached} of ${x.dials}` }))} />
    </Panel>
    <Panel title="By weekday" meta="Reach rate" foot={bw && <>Hottest · <b>{bw.label}</b></>}>
      <Rows onPick={i=>inspect({title:wds[i].label,weekday:wds[i].key})} rows={wds.map(x => ({ label: x.label, frac: rate(x) / maxWd, right: x.dials ? pctTxt(x.reached, x.dials) : '', dim: x.dials < MIN, hue: 'connects', tip: `${x.reached} of ${x.dials} dials` }))} />
    </Panel>

    <Panel span={2} title="By hour of day" meta="Eastern" foot={bh && <>Best hour with {MIN}+ dials · <b>{bh.label}</b> · {pctTxt(bh.reached, bh.dials)} reached</>}>
      <Rows onPick={i=>inspect({title:hrs[i].label+' ET',hour:hrs[i].key})} head={['Hour', 'Dials', 'Reach rate', 'Rate']} rows={hrs.map(x => ({ label: x.label, n: x.dials, frac: rate(x) / maxHr, right: x.dials ? pctTxt(x.reached, x.dials) : '',
        dim: x.dials < MIN, hue: bh && x.key === bh.key ? 'sold' : 'dials', tip: `${x.label}: ${x.reached} reached of ${x.dials}` }))} />
    </Panel>
    <Panel span={2} title="By list" meta={r.label} foot={`Trust a row once it has about ${MIN} dials. Grey bars have fewer.`}>
      <Rows onPick={i=>{inspect({list:lists[i].key,title:lists[i].label});}} head={['List', 'Dials', 'Reach rate', 'Rate']} rows={lists.map(x => ({ label: x.label, n: x.dials, frac: rate(x) / maxL, right: x.dials ? pctTxt(x.reached, x.dials) : '',
        dim: x.dials < MIN, hue: 'dials', tip: `${x.label}: ${x.reached} reached of ${x.dials}` }))} />
    </Panel>

    <Panel span={4} title="When to dial" meta={'Reach rate · '+TZ_NAME} foot={<>{bc && <>Best slot · <b>{bc.label}</b> · {pctTxt(bc.reached, bc.dials)} of {bc.dials} dials reached. </>}Each tile is the share of dials that reached someone. Dots are slots with fewer than 10 dials.</>}>
      <div className="heat">
        <span />{R.WEEKDAYS.map(w => <span className="hh" key={w}>{w}</span>)}
        {grid.map((row, i) => [
          <span className="hl" key={'h' + i}>{R.hourLabel(7 + i)}</span>,
          ...row.map(c => {
            const v = c.dials >= 10 ? rate(c) / maxRate : 0;
            return <button key={c.key} disabled={!c.dials&&!c.reached}
              aria-label={c.label+' · '+c.dials+' dials · '+c.reached+' reached'}
              onClick={()=>{inspect({slot:c.key,title:c.label});}} className={`cell ${c.dials === 0 ? 'none' : c.dials < 10 ? 'few' : v > .55 ? 'hot' : ''}`} style={c.dials >= 10 ? { ['--a' as string]: (0.12 + 0.88 * v).toFixed(2) } : undefined}
              data-tip={c.dials ? `${c.label}: ${c.reached} of ${c.dials} reached (${pctTxt(c.reached, c.dials)})` : `${c.label}: no dials`}>
              {c.dials >= 10 ? pctTxt(c.reached, c.dials) : c.dials ? '·' : ''}</button>;
          }),
        ])}
      </div>
    </Panel>
    <ReachByDialPanel d={d} r={r} span={4} />
  </>;
}

// ---------- Daily history ----------
function History({ d,pick }: { d: D;pick:Pick }) {
  const inspect=useContext(Inspect);
  const [n, setN] = useState(14);
  const r: R.Range = { from: addDays(startOfDay(d.now, TZ), -(n - 1), TZ), to: addDays(startOfDay(d.now, TZ), 1, TZ), label: '' };
  const metric=useMetric(r,pick);
  function show(day:number,label:string){
    const range=dayRange(day);
    const keys:Record<string,string>={'Callbacks':'callback','Hung up / Not interested':'hungup','Bad #':'bad',DNC:'dnc'};
    if(keys[label]) inspect({title:label,range,outcome:keys[label]});
    else metric(({'Connect %':'Connects','Close %':'Sold',Monthly:'Sale ALP'} as Record<string,string>)[label]??label,range);
  }
  const rows0 = R.daily(d.log, d.sales, r, TZ).reverse();
  const cols: [string, (x: R.DayRow) => string | number, string?][] = [
    ['Dials', x => x.dials], ['Connects', x => x.connects], ['Connect %', x => (x.dials ? pctTxt(x.connects, x.dials) : '–'), 'c-connects'],
    ['Scheduled', x => x.scheduled], ['Presented', x => x.presented], ['Sold', x => x.sold], ['Close %', x => (x.presented ? pctTxt(x.sold, x.presented) : '–'), 'c-sold'],
    ['Sale ALP', x => (x.alp ? fmt$(x.alp) : '–'), 'c-sold'], ['Monthly', x => (x.monthly ? fmt$(x.monthly) : '–')], ['Callbacks', x => x.callbacks], ['No-shows', x => x.noShows],
    ['Hung up / Not interested', x => x.hungUp], ['Bad #', x => x.bad], ['DNC', x => x.dnc], ['Imported', x => x.imported],
  ];
  // sort by the real number behind each column (percent and dollar columns show text)
  const raw: Record<string, (x: R.DayRow) => number | null> = { 'Connect %': x => x.dials ? x.connects / x.dials : null, 'Close %': x => x.presented ? x.sold / x.presented : null,
    'Sale ALP': x => x.alp, Monthly: x => x.monthly };
  const { sorted: rows, th } = useSort(rows0, Object.fromEntries([['day', (x: R.DayRow) => x.day], ...cols.map(c => [c[0], raw[c[0]] ?? ((x: R.DayRow) => c[1](x))])]));
  const csv = () => saveText('daily-history.csv', [['Day', ...cols.map(c => c[0])], ...rows.map(x => [wdMd.format(x.day), ...cols.map(c => c[1](x))])]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
  return (
    <Panel span={4} title="Daily history" meta={<span className="seg mini">{[7, 14, 30].map(k => <button key={k} className={n === k ? 'on' : ''} onClick={() => setN(k)}>Last {k} days</button>)}</span>}
      foot={<button className="linkish" onClick={csv}>Export CSV</button>}>
      <div className="tscroll"><table className="rt dayhist">
        <thead><tr>{th('day', 'Day', '', -1)}{cols.map(c => th(c[0], c[0], 'r'))}</tr></thead>
        <tbody>{rows.map(x => (
          <tr key={x.day} className={x.dials || x.sold || x.presented || x.imported ? '' : 'quiet'}><td><button className="linkish" onClick={()=>inspect({title:"Daily activity",range:dayRange(x.day)})}>{wdMd.format(x.day)}</button></td>{cols.map(c => { const v = c[1](x); return <td key={c[0]} className={`r num ${v && v !== '–' ? c[2] ?? '' : 'muted'}`}>{v === 0 || v==='–' ? '–' : <button className="linkish" aria-label={wdMd.format(x.day)+' · '+c[0]+' · '+v} onClick={()=>show(x.day,c[0])}>{v}</button>}</td>; })}</tr>
        ))}</tbody>
      </table></div>
    </Panel>
  );
}

function AgentComparison({d,r,pick}:{d:D;r:R.Range;pick:Pick}){
  const nameOf=useContext(AgentOf);
  const agents=useMemo(()=>{
    const map=new Map<string,{id:string;example:string;dials:number;reached:number;standard:number;trial:number}>();
    function get(contactId:string){
      const id=contactId.split(':')[0];
      const a=map.get(id)??{id,example:contactId,dials:0,reached:0,standard:0,trial:0};
      map.set(id,a);return a;
    }
    for(const e of d.log) if(e.at>=r.from && e.at<r.to){
      if(e.kind==='Dial') get(e.contactId).dials+=e.count;
      if(e.kind==='Tag' && e.reach) get(e.contactId).reached++;
    }
    for(const s of d.sales) if(pAt(s)>=r.from && pAt(s)<r.to){
      const a=get(s.contactId);
      if(s.alpType==='Trial') a.trial+=s.alp; else a.standard+=s.alp;
    }
    return [...map.values()].sort((a,b)=>b.trial+b.standard-a.trial-a.standard);
  },[d.sales,d.log,r.from,r.to]);
  if(!agents.length || agents.some(a=>!a.example.includes(":"))) return null;
  return <Panel title="Agent comparison" span={2} meta="Selected agents with activity">
    <div className="tscroll"><table className="qt"><thead><tr><th>Agent</th><th>Dials</th><th>Reach</th><th>Standard</th><th>Trial</th><th>Total ALP</th></tr></thead>
      <tbody>{agents.map(a=><tr key={a.id}><td>{nameOf(a.example)}</td><td>{a.dials}</td><td>{pctTxt(a.reached,a.dials)}</td><td>{fmt$(a.standard)}</td><td>{fmt$(a.trial)}</td>
        <td><button className="linkish" onClick={()=>pick(nameOf(a.example)+' · '+r.label,s=>s.contactId.startsWith(a.id+':') && pAt(s)>=r.from && pAt(s)<r.to)}>{fmt$(a.standard+a.trial)} ›</button></td>
      </tr>)}</tbody></table></div>
  </Panel>;
}
