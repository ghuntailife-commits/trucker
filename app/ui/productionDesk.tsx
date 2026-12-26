'use client';
// Production (T-030, private preview): what posted, what changed and what needs the agent next. Made-up deals only.
// Nothing here reads AWS, ICM or MODS, and nothing sends, submits or creates Today tasks. The rules live in src/production/.
import { useEffect, useState, type ReactNode } from 'react';
import {
  allRequests, counts, CREDIT_ISSUE_TEXT, creditTotal, dealItems, dueWarning, FLAG_TEXT, formTitle, isDone, isOpen, itemKey, leftToAnswer, lastChecked, lastVerified, markHandled, markResponded, milestones, openTicket, requestKey, requestMark, sameItem,
  settleCredits, SOURCE_APPS, SOURCE_LABEL, statusLine, ticketStillGood, unmarkHandled, type ActionItem, type Deal, type QueueItem,
} from '../../src/production/deals';
import { caseHistory, inFilter, monthTotal, type CheckItem, type ProductionFilter } from '../../src/production/desk';
import { ModView } from './productionMod';
import { Drawer, dueText, Holds, Kind, money, Popup, ProofLine, shortDay, sourceText, Src, Status, URGENCY, when } from './productionParts';
import type { Checklist, Production } from './productionState';
import { TZ } from './shared';
import s from './productionDesk.module.css';

type Say = (t: string) => void;
const BACK = { today: 'Today', home: 'Home' };

export function ProductionPage({ prod, agentName, say, onSpotter }: { prod: Production; agentName: string; say: Say; onSpotter?: () => void }) {
  const { desk, view, setView, today } = prod, f = view.filter;
  const [check, setCheck] = useState<{ dealId: string; noteId: string } | null>(null), [reply, setReply] = useState<{ dealId: string; action: ActionItem } | null>(null);
  const openDeal = desk.deals.find(d => d.id === view.dealId) ?? null;
  const month = desk.months.find(m => m.month === view.month) ?? desk.months[0] ?? null;
  const due = desk.queue.filter(i => i.urgency === 'overdue' || i.urgency === 'today'), all = counts(desk.queue), n = (x: ProductionFilter) => desk.queue.filter(inFilter(x)).length;
  const tiles: { f: ProductionFilter; label: string; value: string; sub: string; tone?: string }[] = [
    { f: 'action', label: 'Needs you now', value: String(due.length), sub: `overdue or due today \u00b7 ${all.actions} open on ${all.policies} policies`, tone: due.length ? s.redNum : '' },
    { f: 'notes', label: 'AWS sales notes', value: String(n('notes')), sub: 'notes, questionnaires, follow-ups and eApp' },
    { f: 'mods', label: 'Conservation & MODS', value: String(n('mods')), sub: 'open now. Never changes posted credit', tone: n('mods') ? s.amberNum : '' },
    { f: 'approved', label: 'Approved, check ICM', value: String(n('approved')), sub: 'SGA approved, no posting seen' },
    { f: 'posted', label: month ? `ICM ${month.label}` : 'Posted credit', value: month ? money(month.net) : 'None', sub: month ? `net for this ICM month only \u00b7 ${month.policies} ${month.policies === 1 ? 'policy' : 'policies'}` : 'no ICM rows read' },
  ];
  const more: { f: ProductionFilter; label: string; count: number }[] = [{ f: 'waiting', label: 'Waiting for the carrier', count: desk.waiting.length }, { f: 'check', label: 'To check', count: desk.checks.length }, { f: 'all', label: 'All deals', count: desk.deals.length }];
  const title = f === 'action' ? 'Next up' : f === 'posted' ? `Posted in ICM ${month?.label ?? ''}` : [...tiles, ...more].find(t => t.f === f)!.label;
  const show = (i: QueueItem) => setView({ dealId: i.deal.id, modId: i.action.kind === 'mod' ? i.action.id : null });
  const list = (items: QueueItem[], quiet = false) => <ol className={s.rows}>{items.map(i => <QueueRow key={`${i.deal.id}|${itemKey(i.action)}`} i={i} prod={prod} quiet={quiet} onOpen={() => show(i)} />)}</ol>;
  const dated = desk.dated.filter(inFilter(f)), undated = desk.undated.filter(inFilter(f)), queueLike = ['action', 'notes', 'mods', 'approved'].includes(f), warn = desk.waiting.filter(dueWarning);
  const ledger = f === 'posted' ? desk.deals.filter(d => settleCredits(d.credits).rows.some(c => (c.month ?? c.period) === month?.month)) : desk.deals;

  return (
    <div className={`respage ${s.page}`}>
      <section className="hero">
        <div className="title">
          {prod.from && <button className={`linkish ${s.back}`} onClick={prod.back}>{'\u2039'} Back to {BACK[prod.from]}</button>}
          <div className="eyebrow">Private preview {'\u00b7'} made-up deals {'\u00b7'} {agentName}</div>
          <h1>Production</h1>
        </div>
        <SourceBar prod={prod} />
        {onSpotter && <button className={`btn sm ${s.spotter}`} onClick={onSpotter}>Spotter</button>}
      </section>
      <div className={s.note} role="note">Made-up data. Nothing comes from AWS, ICM or MODS yet, and nothing is sent, submitted or added to Today.
        {desk.rejected > 0 && <> {desk.rejected} record{desk.rejected === 1 ? '' : 's'} from another agent {desk.rejected === 1 ? 'was' : 'were'} left out.</>}</div>

      <div className={s.tiles} role="group" aria-label="Filter the queue">
        {tiles.map(t => <button key={t.f} aria-pressed={f === t.f} className={`${s.tile} ${f === t.f ? s.on : ''} ${t.tone ?? ''}`} onClick={() => setView({ filter: t.f })}>
          <span className={s.tlabel}>{t.label}</span><b>{t.value}</b><span className={s.tsub}>{t.sub}</span></button>)}
      </div>
      <div className={s.more} role="group" aria-label="More lists">
        {more.map(t => <button key={t.f} aria-pressed={f === t.f} className={f === t.f ? s.on : ''} onClick={() => setView({ filter: t.f })}>{t.label} <b>{t.count}</b></button>)}</div>

      {f !== 'all' && f !== 'posted' && <section className={`panel ${s.queue}`} aria-label={title}>
        <header className={s.ph}><h2>{title}</h2>
          <span className={s.muted}>{f === 'waiting' ? 'Your part is done. Each one stays open until the carrier confirms.' : f === 'check' ? 'Not counted as actions.' : `${dated.length + undated.length} open \u00b7 most urgent first`}</span>
          {f !== 'action' && <button className="linkish" onClick={() => setView({ filter: 'action' })}>Show everything</button>}</header>
        {queueLike && <>
          {dated.length + undated.length === 0 && <p className={s.empty}>{prod.summary.behind.length ? 'Nothing open in what was last read. Some sources are out of date, see above.' : 'Nothing open here.'}</p>}
          {dated.length > 0 && list(dated)}
          {undated.length > 0 && <><h3 className={s.group}>No due date</h3>{list(undated)}</>}
          {f === 'action' && warn.length > 0 && <><h3 className={s.group}>Waiting for the carrier, deadline close</h3>{list(warn, true)}</>}</>}
        {f === 'waiting' && (desk.waiting.length ? list(desk.waiting, true) : <p className={s.empty}>Nothing is waiting on the carrier.</p>)}
        {f === 'check' && (desk.checks.length ? <ul className={s.checks}>{desk.checks.map(c => <Check key={c.id} c={c} onOpen={c.deal ? () => setView({ dealId: c.deal!.id, modId: c.modId }) : undefined} />)}</ul> : <p className={s.empty}>Nothing odd to check.</p>)}
      </section>}

      <section className={`panel ${s.ledger}`} aria-label={f === 'posted' ? title : 'All deals'}>
        <header className={s.ph}><h2>{f === 'posted' ? title : 'All deals'}</h2><span className={s.muted}>{ledger.length} policies</span>
          {f === 'posted' && desk.months.length > 0 && <label className={s.month}>ICM month <select value={month?.month} onChange={e => setView({ month: e.target.value })}>{desk.months.map(m => <option key={m.month} value={m.month}>{m.label}</option>)}</select></label>}
          {f === 'posted' && month && <span className={s.muted}>Gross {money(monthTotal(desk.deals, month.month).gross)} {'\u00b7'} Net {money(monthTotal(desk.deals, month.month).net)}. The month comes from the ICM report, not from Dispatch.</span>}
          {(f === 'all' || f === 'posted') && <button className="linkish" onClick={() => setView({ filter: 'action' })}>Back to the queue</button>}</header>
        <Ledger deals={ledger} prod={prod} month={f === 'posted' ? month?.month ?? null : null} />
      </section>

      {openDeal && <CaseDrawer key={openDeal.id} deal={openDeal} prod={prod} say={say} onChecklist={noteId => setCheck({ dealId: openDeal.id, noteId })} onReply={action => setReply({ dealId: openDeal.id, action })} />}
      {check && <QuestionnaireCheck {...check} prod={prod} agentName={agentName} say={say} onClose={() => setCheck(null)} />}
      {reply && <ReplyDraft {...reply} prod={prod} agentName={agentName} say={say} onClose={() => setReply(null)} />}
    </div>
  );
}

/** ICM and Impact are two apps. Each part of Impact is read, and goes out of date, on its own. */
function SourceBar({ prod }: { prod: Production }) {
  return <div className={s.sources} aria-label="Where this comes from">
    {SOURCE_APPS.map(a => <section key={a.app} aria-label={a.app}><b>{a.app}</b><ul>
      {a.sections.map(id => { const x = prod.desk.sources.find(y => y.source === id); return x && <li key={id} className={x.health === 'ok' ? '' : s.warn}>
        {a.sections.length > 1 && <span className={s.sname}>{SOURCE_LABEL[id]}</span>}<span>{sourceText(x, prod.today)}</span></li>; })}</ul></section>)}
  </div>;
}

function QueueRow({ i, prod, quiet, onOpen }: { i: QueueItem; prod: Production; quiet?: boolean; onOpen: () => void }) {
  const src = prod.desk.sources.find(x => x.source === i.action.source), a = i.action;
  return <li><button className={s.row} onClick={onOpen}>
    <span className={`${s.urg} ${quiet && !dueWarning(i) ? '' : s['u_' + i.urgency]}`}>{quiet ? 'Waiting' : URGENCY[i.urgency]}</span>
    <span className={s.who}><b>{i.deal.insured}</b><span className={s.sub}>{i.deal.policyNumber ? `Policy ${i.deal.policyNumber}` : i.deal.appNumber} {'\u00b7'} {statusLine(i.deal, prod.desk.sources)}</span></span>
    <span className={s.what}><Kind a={a} /><span>{quiet ? `Waiting for ${SOURCE_LABEL[a.source]} to confirm` : a.next}</span>
      {i.flags.map(x => <span key={x.reason} className={s.warnText}>{FLAG_TEXT[x.reason]}</span>)}
      {!quiet && a.respondedAt && <span className={s.sub}>Response prepared. Still yours to finish.</span>}
      {a.missingSince && <span className={s.sub}>Not on the latest list. That does not mean it&rsquo;s cleared.</span>}</span>
    <span className={s.due}>{dueText(a.dueAt, prod.today)}</span>
    <span className={s.seen}>{src && src.health !== 'ok' && <span className={s.warnText}>{SOURCE_LABEL[a.source]} {src.health === 'login' ? 'needs sign-in' : 'is out of date'}</span>}
      <span className={s.sub}>Read {when(a.seenAt, prod.today)}</span></span>
    <span className={s.chev} aria-hidden>{'\u203a'}</span></button></li>;
}

const Check = ({ c, onOpen }: { c: CheckItem; onOpen?: () => void }) => <li><b>{c.title}</b>{c.deal && <span> {'\u00b7'} {c.deal.insured}</span>}<p>{c.detail}</p>{onOpen && <button className="btn sm" onClick={onOpen}>Open the case</button>}</li>;

function Ledger({ deals, prod, month }: { deals: Deal[]; prod: Production; month: string | null }) {
  const { today, desk } = prod;
  return <div className={s.tablewrap}><table className={s.table}>
    <thead><tr><th>Client</th><th className={s.hideS}>Application</th><th className={s.hideS}>Policy</th><th className={s.num}>{month ? 'Net this month' : 'ALP'}</th><th className={s.hideS}>Last verified</th><th>Status</th><th className={s.hideS}>Next action</th><th>Due</th><th className={s.hideS}>Last read</th></tr></thead>
    <tbody>{deals.map(d => {
      const lv = lastVerified(d), { todo, waiting } = dealItems(d, desk.sources, today, TZ), na = todo[0];
      return <tr key={d.id} onClick={() => prod.setView({ dealId: d.id, modId: null })}>
        <td className={s.name}><button className={s.rowbtn}>{d.insured}</button><span className={`${s.sub} ${s.showS}`}>{d.policyNumber ? `Policy ${d.policyNumber}` : d.appNumber}</span></td>
        <td className={`${s.mono} ${s.hideS}`}>{d.appNumber}</td>
        <td className={`${s.nowrap} ${s.hideS}`}>{d.policyNumber ? <span className={s.mono}>{d.policyNumber}</span> : <span className={s.muted}>Not read</span>}</td>
        <td className={s.num}>{money(month ? creditTotal(d, month).net : d.alp)}{!month && d.alpType === 'Trial' && <em className={s.trial}>Trial</em>}</td>
        <td className={s.hideS}>{lv ? <>{lv.label}<span className={s.sub}>{shortDay(lv.at)} {'\u00b7'} {SOURCE_LABEL[lv.source]}</span></> : <span className={s.muted}>Unknown</span>}</td>
        <td><Status text={statusLine(d, desk.sources)} /></td>
        <td className={s.hideS}>{na ? <>{na.action.next}{todo.length > 1 && <span className={s.sub}>and {todo.length - 1} more</span>}</> : <span className={s.muted}>{waiting.length ? 'Waiting for the carrier' : 'Nothing open'}</span>}</td>
        <td className={`${s.nowrap} ${na && (na.urgency === 'overdue' || na.urgency === 'today') ? s.hot : ''}`}>{na ? dueText(na.action.dueAt, today) : ''}</td>
        <td className={`${s.muted} ${s.nowrap} ${s.hideS}`}>{when(lastChecked(d), today)}</td></tr>;
    })}</tbody></table></div>;
}

// ---------- One case ----------

function CaseDrawer({ deal, prod, say, onChecklist, onReply }: { deal: Deal; prod: Production; say: Say; onChecklist: (noteId: string) => void; onReply: (a: ActionItem) => void }) {
  const { desk, today, view, setView } = prod, mods = desk.mods.get(deal.id) ?? [], mod = mods.find(m => m.board.modId === view.modId) ?? null;
  const close = () => setView({ dealId: null, modId: null }), up = () => (mod ? setView({ modId: null }) : close());
  const { todo, waiting } = dealItems(deal, desk.sources, today, TZ), closed = deal.actions.filter(a => !isOpen(a)), ms = milestones(deal), lv = lastVerified(deal);
  const credit = settleCredits(deal.credits), checks = desk.checks.filter(c => c.deal?.id === deal.id), total = creditTotal(deal), months = new Set(credit.rows.map(c => c.period)).size;
  const health = (id: string) => desk.sources.find(x => x.source === id)?.health;
  return <Drawer label={`${deal.insured}, ${deal.policyNumber ? `policy ${deal.policyNumber}` : deal.appNumber}`} wide={!!mod} onClose={up}>
    <header className={s.dh}>
      <div>{mod && <button className={`linkish ${s.back}`} onClick={() => setView({ modId: null })}>{'\u2039'} Everything for {deal.insured}</button>}
        <h2>{mod ? `MOD ${mod.board.modId}` : deal.insured}</h2>
        {!mod && <div className={s.sub}>{deal.policyNumber ? `Policy ${deal.policyNumber}` : 'Policy number not read yet'} {'\u00b7'} App {deal.appNumber} {'\u00b7'} {deal.plan} {'\u00b7'} {money(deal.alp)} ALP{deal.alpType === 'Trial' && ' trial'}</div>}</div>
      <button className="iconbtn" aria-label="Close" onClick={close} data-first>{'\u2715'}</button>
    </header>
    <div className={s.dbody} key={mod?.board.id ?? 'case'}>
      {mod ? <ModView m={mod} prod={prod} say={say} onQueue={close} /> : <>
        <div className={s.statusrow}><Status text={statusLine(deal, desk.sources)} /><span className={s.muted}>{lv ? <>Last verified: {lv.label}, {shortDay(lv.at)} ({SOURCE_LABEL[lv.source]})</> : 'No source has shown this deal yet.'}</span></div>
        {checks.map(c => <div key={c.id} className={s.reqhold}><b>{c.title}.</b> {c.detail}{c.modId && <> <button className="linkish" onClick={() => setView({ modId: c.modId })}>Open the MOD</button></>}</div>)}

        <h3>Needs you {todo.length > 0 && <span className={s.count}>{todo.length}</span>}</h3>
        {todo.length === 0 && <p className={s.muted}>{waiting.length ? 'Nothing right now. Your part is done on what is open.' : 'Nothing open.'}</p>}
        {todo.map(i => <Item key={itemKey(i.action)} i={i} deal={deal} prod={prod} say={say} onChecklist={onChecklist} onReply={onReply} />)}
        {waiting.length > 0 && <><h3>Waiting for the carrier <span className={s.count2}>{waiting.length}</span></h3>{waiting.map(i => <Item key={itemKey(i.action)} i={i} deal={deal} prod={prod} say={say} onChecklist={onChecklist} onReply={onReply} />)}</>}

        <h3>Milestones</h3>
        <ol className={s.track}>{ms.map(m => <li key={m.id} className={m.at ? s.done : ''}><span className={s.dot} aria-hidden /><span className={s.ml}>{m.label}</span>
          <span className={s.md}>{m.at ? <>{shortDay(m.at)} <Src id={m.from!} /></> : <span className={s.muted}>Unknown {'\u00b7'} {health(m.source) === 'login' ? `${SOURCE_LABEL[m.source]} needs sign-in` : 'not seen yet'}</span>}</span></li>)}</ol>

        <h3>ICM credit</h3>
        {credit.rows.length ? <div className={s.credit}>
          <table><thead><tr><th>ICM month</th><th>Posted</th><th>Read</th><th>Gross</th><th>Net</th></tr></thead><tbody>
            {credit.rows.map((c, n) => <tr key={c.id ?? n}><td>{c.period}{c.net < 0 && <span className={s.sub}>Reversal</span>}{(c.revision ?? 1) > 1 && <span className={s.sub}>Corrected</span>}</td><td>{shortDay(c.postedAt ?? null)}</td><td>{shortDay(c.seenAt)}</td><td>{money(c.gross)}</td><td>{money(c.net)}</td></tr>)}</tbody>
            {credit.rows.length > 1 && <tfoot><tr><td colSpan={3}>This policy{months > 1 ? `, all ${months} months` : ''}</td><td>{money(total.gross)}</td><td>{money(total.net)}</td></tr></tfoot>}</table>
          {credit.issues.map(x => <p key={x} className={s.warnline}>{CREDIT_ISSUE_TEXT[x]}</p>)}
          <p className={s.sub}>Only an ICM row changes this. A MOD or Conservation notice never does.</p></div>
          : <p className={s.muted}>No ICM row read for this policy.</p>}

        {deal.requests.some(r => r.origin === 'spotter') && <><h3>Spotter suggestions</h3>{deal.requests.filter(r => r.origin === 'spotter').map(r => <div key={r.id} className={s.reqhold}><b>A suggestion, not a carrier request</b> {'\u00b7'} {r.forms.join(', ')}. Only send it if underwriting asks.</div>)}</>}
        {closed.length > 0 && <><h3>Cleared</h3>{closed.map(a => <div key={itemKey(a)} className={s.cleared}><Kind a={a} /> {a.summary} {'\u00b7'} cleared {shortDay(a.clearedAt!)} <Src id={a.source} />{a.kind === 'mod' && mods.some(m => m.board.modId === a.id) && <button className="linkish" onClick={() => setView({ modId: a.id })}>Open</button>}</div>)}</>}

        <h3>History</h3>
        <ol className={s.hist}>{caseHistory(deal, mods).map((h, n) => <li key={n}><span className={s.hd}>{shortDay(h.at)}</span><Src id={h.source} /><span>{h.text}</span>{h.seenAt - h.at > 86_400_000 && <span className={s.sub}>read {shortDay(h.seenAt)}</span>}</li>)}</ol>
        {!deal.evidence.length && <p className={s.muted}>Nothing read yet.</p>}
      </>}
    </div>
  </Drawer>;
}

const EAPP = ['Open the application in eApp and find what is missing.', 'Go over it with the client before anything is signed.', 'Get the signature in eApp.', 'Leave the AWS item open until AWS shows it cleared.'];

function Item({ i, deal, prod, say, onChecklist, onReply }: { i: QueueItem; deal: Deal; prod: Production; say: Say; onChecklist: (noteId: string) => void; onReply: (a: ActionItem) => void }) {
  const a = i.action, { today, desk } = prod, src = desk.sources.find(x => x.source === a.source), done = isDone(deal, a), left = leftToAnswer(deal, a);
  const reqs = deal.requests.filter(r => a.source === 'aws' && r.noteId === a.id && r.origin === 'carrier').filter((r, n, xs) => xs.findIndex(x => x.id === r.id) === n), review = (id: string) => desk.reviews.get(requestKey(deal.id, id));
  const offered = reqs.some(r => review(r.id)?.ok), started = prod.checklists[`${deal.id}|${a.id}`], writes = a.kind === 'salesNote' || a.kind === 'uwFollowUp';
  const finish = (label: string, ask: string) => <ProofLine label={label} ask={ask} button="I finished this" onSave={note => { prod.changeDeal(deal.id, (d, at) => markHandled(d, a, { at, by: prod.agent, note, requests: allRequests(deal, a) })); say(`Recorded. It stays open until ${SOURCE_LABEL[a.source]} confirms.`); }} />;
  let act: ReactNode = null;
  if (a.kind === 'mod') act = <button className="btn primary" onClick={() => prod.setView({ modId: a.id })}>{done ? 'Open this MOD' : 'Open letter and response'}</button>;
  else if (done) act = <button className="linkish" onClick={() => prod.changeDeal(deal.id, d => unmarkHandled(d, a))}>Undo, I haven&rsquo;t finished it</button>;
  else if (a.kind === 'questionnaire' && (offered || started)) act = <button className="btn primary" onClick={() => onChecklist(a.id)}>{started ? 'Continue the questionnaire steps' : 'Review questionnaire'}</button>;
  else if (writes) act = <button className="btn primary" onClick={() => onReply(a)}>{a.respondedAt ? 'Open the draft reply' : 'Draft a reply for the AWS note'}</button>;
  return <div className={s.item}>
    <div className={s.itop}><Kind a={a} /><span className={i.urgency === 'overdue' || i.urgency === 'today' ? s.hot : s.muted}>{dueText(a.dueAt, today)}</span></div>
    <p>{a.summary}</p>
    <div className={s.sub}>Opened {shortDay(a.openedAt)} {'\u00b7'} read {when(a.seenAt || null, today)}{src && src.health !== 'ok' && <> {'\u00b7'} <span className={s.warnText}>{SOURCE_LABEL[a.source]} {src.health === 'login' ? 'needs sign-in' : 'is out of date'}, this may have changed</span></>}</div>
    {i.flags.map(f => <div key={f.reason} className={s.reqhold}><b>Needs a look.</b> {FLAG_TEXT[f.reason]}</div>)}
    {a.missingSince && <div className={s.reqhold}>Not on the latest list since {shortDay(a.missingSince)}. That does not mean it&rsquo;s cleared.</div>}
    {done && a.handled && <div className={s.okline}>You recorded this {when(a.handled.at, today)}: {a.handled.note}. Waiting for {SOURCE_LABEL[a.source]} to confirm.</div>}
    {left.length > 0 && <div className={s.reqhold}><b>Part of this note is still open.</b> You recorded an answer {when(a.handled!.at, today)}, and it did not cover {left.map(r => r.forms.join(', ') || 'a request with no form named').join(', ')}.</div>}
    {!done && !left.length && a.respondedAt && <div className={s.okline}>Response prepared {when(a.respondedAt, today)}. Still yours to finish.</div>}
    {reqs.map(r => { const v = review(r.id)!; if (a.handled?.requests?.includes(requestMark(r)) && (done || left.length)) return <div key={r.id} className={s.reqok}><b>Answered</b> {'\u00b7'} {r.forms.join(', ')}</div>; return <div key={r.id} className={v.ok ? s.reqok : s.reqhold}><b>{v.ok ? 'Carrier request' : 'Held for you to check'}</b> {'\u00b7'} {r.forms.join(', ')}{!v.ok && <>. {v.detail}</>}</div>; })}
    {a.kind === 'eapp' && !done && <ol className={s.steps}>{EAPP.map(x => <li key={x}>{x}</li>)}</ol>}
    {a.kind !== 'icmCheck' && <div className={s.iact}>{act}</div>}
    {!done && (a.kind === 'conservation' || a.kind === 'eapp' || a.kind === 'delivery') && finish('When you\u2019ve done your part', a.kind === 'conservation' ? 'What you did, for example: new draft date set' : 'What shows it, for example: signed in eApp')}
    {!done && a.kind === 'questionnaire' && !offered && !started && finish('If you handled it another way', 'What you did')}
    {a.kind !== 'mod' && a.kind !== 'icmCheck' && <details className={s.pretend}><summary>Preview only</summary><button className="btn sm" onClick={() => { prod.pretendCleared(deal.id, a); say('Made-up clearance applied in this preview.'); }}>Pretend {SOURCE_LABEL[a.source]} clears it</button></details>}
  </div>;
}

// ---------- Questionnaire steps (made up, and separate from the real forms) ----------

const Q_STEPS: { id: 'reviewed' | 'delivered' | 'thread'; title: string; body: string; ask: string; button: string }[] = [
  { id: 'reviewed', title: 'Forms filled in and checked with the client', body: 'In the real version the forms open here, blank, for this client only.', ask: 'When you went over them', button: 'Forms checked' },
  { id: 'delivered', title: 'Forms sent to the agency eApps mailbox', body: 'Sending is its own step with its own proof. This preview sends nothing.', ask: 'What shows it was sent', button: 'Record it' },
  { id: 'thread', title: 'AWS note answered', body: 'Reply on the same sales note so underwriting knows the forms are in.', ask: 'What you wrote, in a few words', button: 'Record it' },
];

/** Uses only the made-up request. It never opens the real forms, signatures, saved preferences or a PDF. */
function QuestionnaireCheck({ dealId, noteId, prod, agentName, say, onClose }: { dealId: string; noteId: string; prod: Production; agentName: string; say: Say; onClose: () => void }) {
  const key = `${dealId}|${noteId}`, list = prod.checklists[key], deals = prod.desk.deals, [sure, setSure] = useState(false);
  const fresh = openTicket(deals, dealId, noteId, prod.agent), ticket = list?.ticket ?? fresh, deal = deals.find(d => d.id === dealId), good = !!ticket && ticketStillGood(ticket, deals, prod.agent);
  const aws = deal?.actions.find(a => a.id === noteId && a.source === 'aws' && (a.kind === 'questionnaire' || a.kind === 'salesNote'));
  const heldBack = (deal?.requests ?? []).filter(r => r.noteId === noteId && !(aws?.handled?.requests ?? []).includes(requestMark(r))).map(r => ({ r, v: prod.desk.reviews.get(requestKey(dealId, r.id)) })).filter(x => x.v && !x.v.ok);
  if (!ticket) return <Popup title="Questionnaire request" onClose={onClose}><p>This request can&rsquo;t be opened any more. It was cleared, handled or changed.</p><div className={s.iact}><button className="btn" onClick={onClose}>Close</button></div></Popup>;
  const next = list && Q_STEPS.find(x => !list.steps[x.id]);
  const record = (id: (typeof Q_STEPS)[number]['id'], note: string) => {
    if (!list || !aws || !ticketStillGood(list.ticket, deals, prod.agent)) return;   // checked again right before anything is recorded
    const steps: Checklist['steps'] = { ...list.steps, [id]: { at: Date.now(), note } };
    prod.setChecklist(key, { ...list, steps });
    if (id === 'reviewed') prod.changeDeal(dealId, (d, at) => markResponded(d, aws, at));
    if (Q_STEPS.every(x => steps[x.id])) { prod.changeDeal(dealId, (d, at) => markHandled(d, aws, { at, by: prod.agent, note, requests: ticket.requests })); prod.setChecklist(key, null); say(ticket.leftOut.length ? 'All three steps recorded. Another request on this note still needs you.' : 'All three steps recorded. Waiting for AWS to confirm.'); onClose(); }
  };
  return <Popup title="Questionnaire request" onClose={onClose}>
    <dl className={s.match}><dt>Client</dt><dd>{ticket.insured}</dd><dt>Application</dt><dd className={s.mono}>{ticket.appNumber}</dd><dt>Policy</dt><dd className={s.mono}>{ticket.policyNumber ?? 'Not read yet'}</dd>
      <dt>Writing agent</dt><dd>{agentName} ({ticket.writerId})</dd><dt>Forms asked for</dt><dd>{ticket.forms.map(formTitle).join(', ')}</dd><dt>From</dt><dd>AWS sales note, carrier request</dd></dl>
    {heldBack.length > 0 && <div className={s.reqhold}><b>Not included</b> {'\u00b7'} {heldBack.map(({ r, v }) => `${r.forms.join(', ')}: ${(v as { detail: string }).detail}`).join(' ')}</div>}
    {!good && <Holds holds={[{ code: 'changed', detail: 'Something on this note changed after you confirmed it: the client, agent, forms, or a request that was added. Start again from the note.' }]} />}
    {!list ? <>
      <label className={s.chk}><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} /> The client, application and forms match the note</label>
      <p className={s.sub}>After this the client and forms are locked. To change them, start again from the note.</p>
      <div className={s.iact}><button className="btn primary" disabled={!sure || !good} onClick={() => prod.setChecklist(key, { ticket, steps: {} })}>Confirm and start</button></div></>
      : <ol className={s.qsteps}>{Q_STEPS.map(x => { const p = list.steps[x.id]; return <li key={x.id} className={p ? s.done : x === next ? s.now : ''}><b>{x.title}</b>
        {p ? <span className={s.sub}>{p.note} {'\u00b7'} {when(p.at, prod.today)}</span> : x === next ? <><p className={s.sub}>{x.body}</p><ProofLine key={x.id} label="Proof" ask={x.ask} button={x.button} disabled={!good} onSave={t => record(x.id, t)} /></> : <span className={s.sub}>After the step above</span>}</li>; })}</ol>}
    <p className={s.sub}>Preview: no form, signature or PDF is opened, and nothing is sent. The note stays open until AWS clears it.</p>
    {list && <button className="linkish" onClick={() => { prod.setChecklist(key, null); setSure(false); }}>Start again from the note</button>}
  </Popup>;
}

/** The normal route for an underwriter question is a reply on the same AWS sales note, not a separate email. */
function ReplyDraft({ dealId, action, prod, agentName, say, onClose }: { dealId: string; action: ActionItem; prod: Production; agentName: string; say: Say; onClose: () => void }) {
  const deal = prod.desk.deals.find(d => d.id === dealId)!, key = `${dealId}|${action.id}|reply`, now = deal.actions.find(a => sameItem(a, action));
  const text = (prod.work[key] as string | undefined) ?? (action.kind === 'uwFollowUp' ? `Following up on my last reply for ${deal.insured}, application ${deal.appNumber}. Is anything else needed?\n\n${agentName}`
    : `Reply about ${deal.insured}, application ${deal.appNumber}:\n\n[Write what the client told you.]\n\n${agentName}`), blank = /\[[^\]]+\]/.test(text);
  useEffect(() => { if (!now || !isOpen(now) || isDone(deal, now)) onClose(); }, [deal, now, onClose]);
  return <Popup title="Reply for the AWS note" onClose={onClose}>
    <div className={s.dest}><span>Goes to</span><b>AWS {'\u203a'} {deal.appNumber} {'\u203a'} the same sales note {'\u203a'} General Notes</b></div>
    <p className={s.reqok}>{action.summary}</p>
    <textarea className={s.draft} rows={8} value={text} aria-label="Your reply" data-first onChange={e => prod.put(key, e.target.value)} />
    {blank && <p className={s.warnline}>Fill in the part in [brackets] first.</p>}
    <div className={s.iact}><button className="btn primary" disabled={blank} onClick={() => { prod.changeDeal(dealId, (d, at) => markResponded(d, action, at)); void navigator.clipboard?.writeText(text).catch(() => {}); say('Saved and copied. Paste it into the AWS note yourself.'); }}>Save and copy</button></div>
    {now?.respondedAt && <ProofLine label="I posted it on the AWS note" ask="What shows it, for example: posted 2:10 PM" button="Record it" onSave={note => { prod.changeDeal(dealId, (d, at) => markHandled(d, action, { at, by: prod.agent, note, requests: allRequests(deal, action) })); say('Recorded. Waiting for AWS to confirm.'); onClose(); }} />}
    <p className={s.sub}>Dispatch does not post or email this.</p>
  </Popup>;
}
