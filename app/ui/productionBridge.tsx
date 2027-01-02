'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { same } from '../../src/productionPilot/basics';
import type { BridgeReview } from '../../src/productionPilot/bridge';
import c from './productionBridge.module.css';

type Month = BridgeReview['months'][number];
type Controls = {
  disabled: boolean;
  saved?: Record<string, Month>;
  save?: (month: Month) => void;
  historyOnly?: boolean;
};
type Check = BridgeReview['cases'][number];
type Line = readonly [string, number | string];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usd = (cents: number) => money.format(cents === 0 ? 0 : cents / 100);
const date = (iso: string) => new Date(iso + (iso.length === 7 ? '-01' : '') + 'T00:00:00Z').toLocaleDateString('en-US', {
  timeZone: 'UTC', year: 'numeric', month: iso.length === 7 ? 'long' : 'short', day: iso.length === 7 ? undefined : 'numeric',
});
const position = (cents: number) => cents === 0 ? 'Even' : usd(Math.abs(cents)) + (cents < 0 ? ' credit' : ' owed');

function Lines({ rows }: { rows: Line[] }) {
  return <dl className={c.lines}>{rows.map(([k, v], i) =>
    <div key={i}><dt>{k}</dt><dd className={typeof v === 'number' && v < 0 ? c.negative : undefined}>
      {typeof v === 'number' ? usd(v) : v}
    </dd></div>
  )}</dl>;
}

function Release({ m }: { m: Month }) {
  const l = m.status === 'matched' ? m.ledger : null;
  const funding: Line[] = l ? [
    ['Opening position', -l.opening], ['Backend credits', l.backend], ['Backend charges', -l.backendDebit],
    ['Renewal commissions', m.renewal], ['Weekly ledger chargebacks', -m.aal], ['Appointment fees', -l.appointment],
    ['Renewal fees', -l.fees], ['VOTE contributions', -l.vote], ['Prior payment activity', -l.act],
    ['Net account transfers', -l.att], ['Other net activity', -l.other], ['Closing position', position(m.ending)],
  ] : [];
  const prior = date(m.prior);
  // Only explain a release as Backend when all other funding sources cancel.
  const purelyBackend = l && m.cash > 0 && m.cash === -m.ending && m.renewal === 0 &&
    l.opening + l.act === 0 && !l.att && !l.other &&
    [m.aal, l.appointment, l.vote, l.fees].every(n => n >= 0);
  return <>
    <dl className={c.figures}>
      <div><dt>Backend</dt><dd className={l ? c.positive : c.unverified}>{l ? usd(l.backend) : 'Unverified'}</dd>
        <small>{prior} first-year credits</small></div>
      <div><dt>Renewal commissions</dt><dd>{usd(m.renewal)}</dd><small>ICM renewal credit</small></div>
      <div><dt>Ledger chargebacks</dt><dd>{usd(m.aal)}</dd><small>Already in the balance</small></div>
      <div><dt>ICM cash release</dt><dd>{usd(m.cash)}</dd><small>{m.payDate ? 'Pay date · ' + date(m.payDate) : 'No pay date shown'}</small></div>
    </dl>
    {purelyBackend && <p className={c.explain}>
      <b>Why a release with $0 in renewals?</b> The {prior} ledger shows {usd(l.backend)} in Backend
      {l.backend > m.cash ? ' less ' + usd(l.backend - m.cash) + ' in charges' : ''}. That leaves {usd(m.cash)} for this release.
    </p>}
    <div className={c.grid}>
      <section>
        <h3>{prior} ledger</h3>
        {l ? <>
          <p className={c.positive}>{m.accounts} {m.accounts === 1 ? 'account matches' : 'accounts match'} ICM</p>
          <Lines rows={funding.filter(([key, value]) => value !== 0 || ['Opening position', 'Backend credits', 'Renewal commissions', 'Weekly ledger chargebacks'].includes(key))} />
          <p>Credits appear as positive amounts here. Charges reduce the available credit. The ledger groups first-year credits by account, so it cannot assign Backend to a specific policy.</p>
        </> : <>
          <p className={c.warning}>{m.status === 'conflict' ? 'The reports disagree. Compare each account’s balance, prepaid, renewals and chargebacks.' :
            'Add the ' + prior + ' Agent Ledger Statement for all your agent numbers in the assistant.'}</p>
          <p>First-year credits to prepaid reduce an advance balance. Only the matched ledger establishes Backend.</p>
        </>}
      </section>
      <section>
        <h3>Payment check</h3>
        {m.payment === 'matched' && m.cycle && m.net !== null ? <>
          <p className={c.positive}>Impact Payment Summary matches the release</p>
          <Lines rows={[['Payment cycle', date(m.cycle)], ['ACH indicator', m.ach === null ? 'Not shown' : m.ach ? 'Yes' : 'No'], ['Net payment', m.net]]} />
          <p>Other items can change net pay. Check your bank for the deposit date.</p>
        </> : <p className={c.warning}>{m.payment === 'review' ? 'Check the payment cycle and release amount. A unique payment could not be confirmed.' :
          m.cash > 0 ? 'Add the ' + date(m.month) + ' Agent Payment Summary Report in the assistant to check this release.' :
          m.ending < 0 ? 'A ledger credit remains. ICM has yet to confirm a release.' : 'ICM shows no release for this month.'}</p>}
        {m.cleared !== null && <p className={m.cleared ? c.positive : c.warning}>{m.cleared ?
          'The next ledger confirms clearing.' : 'Review the ACT entries on the next ledger.'}</p>}
        <details className={c.detail}>
          <summary>ICM balances and transfers</summary>
          <Lines rows={[['Initial credit to prepaid', m.initial], ['First-year credit to prepaid', m.firstPrepaid], ['Prepaid balance', m.prepaid],
            ['Applied to another account', m.transfer], ['Prior ledger position', position(m.ending)]]} />
          <p>Prepaid amounts use the signs printed in ICM. The cash release already reflects any applied transfers.</p>
        </details>
      </section>
    </div>
  </>;
}

function Monthly({ months, saved, save, disabled, historyOnly }: Pick<BridgeReview, 'months'> & Controls) {
  const [month, setMonth] = useState('');
  const sorted = [...months].sort((a, b) => b.month.localeCompare(a.month));
  const m = sorted.find(r => r.month === month) ?? sorted[0];
  const prior = m && saved?.[m.month];
  const identical = prior && same(prior, m);
  const requested = useRef<Month | null>(null);
  const receipt = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!requested.current) return;
    if (requested.current === m && identical) receipt.current?.focus();
    if (requested.current !== m || prior) requested.current = null;
  }, [m, prior, identical]);
  if (!m) return <p>Read the Monthly Renewal Commission Report in the assistant. Add the prior month’s ledger and the payment month’s summary, then send the updated review.</p>;
  return <>
    <div className={c.monthBar}>
    <label className={c.choose}>Release month
      <select value={m.month} onChange={e => setMonth(e.target.value)}>{sorted.map(x => <option key={x.month} value={x.month}>{date(x.month)}</option>)}</select>
    </label>
    {!historyOnly && save && m.status === 'matched' && m.ledger && <div className={c.save}>
      {prior && <span ref={receipt} role="status" tabIndex={-1} className={identical ? c.positive : c.warning}>
        {identical ? 'Saved in History' : 'Different figures saved. Check History and undo before replacing.'}
      </span>}
      <button type="button" className="btn sm" disabled={disabled || !!prior} onClick={() => { requested.current = m; save(m); }}>Save month</button>
    </div>}
    </div>
    <Release key={m.month} m={m} />
  </>;
}

function Reports({ reports }: Pick<BridgeReview, 'reports'>) {
  const [index, setIndex] = useState(0);
  const selected = reports[index] ? index : 0;
  const report = reports[selected];
  if (!report) return <p>Read a weekly pay or bonus report in the assistant, then send the updated review.</p>;
  return <>
    <label className={c.choose}>Statement
      <select value={selected} onChange={e => setIndex(+e.target.value)}>
        {reports.map((r, i) => <option key={i} value={i}>{r.title} · {r.period}</option>)}
      </select>
    </label>
    <h3>{report.title} · {report.period}</h3>
    {report.lines.length ? <div className={c.report}><Lines rows={report.lines} /></div> : <p>No verified pay lines in this statement.</p>}
    <p>Keep each report separate. Deferred chargebacks can affect a later payment. An unadvanced amount only counts as Backend once the ledger credits it.</p>
  </>;
}

const results = { review: 'Needs review', unmatched: 'No ICM match', exact: 'Assistant match · verify full policy' };
const pageSize = 6;
function Policies({ cases, sources }: Pick<BridgeReview, 'cases' | 'sources'>) {
  const [filter, setFilter] = useState<Check['match'] | 'all'>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const q = query.trim().toLowerCase();
  const filtered = cases.filter(x => (filter === 'all' || filter === x.match) &&
    [x.source, x.tail, x.status, x.icmStatus, x.reason, x.followUp].some(v => v.toLowerCase().includes(q)));
  const more = filtered.length - limit;
  if (!cases.length && !sources.length) return <p>Read Weekly Submit or Weekly Advance Details, then read an application or MOD list from Impact and send the updated review.</p>;
  return <>
    <div className={c.filters}>
      <input type="search" placeholder="Last four, source or status" aria-label="Search Impact policy checks" value={query}
        onChange={e => { setQuery(e.target.value); setLimit(pageSize); }} />
      <select aria-label="Policy match status" value={filter} onChange={e => { setFilter(e.target.value as typeof filter); setLimit(pageSize); }}>
        <option value="all">All checks · {cases.length}</option>
        {(['review', 'unmatched', 'exact'] as const).map(k => <option key={k} value={k}>{results[k]} · {cases.filter(x => x.match === k).length}</option>)}
      </select>
    </div>
    <div className={c.sources}>{sources.map(x => <span key={x.source} className={x.partial || x.skipped ? c.warning : undefined}>
      {x.source} · {x.count} read{x.partial && ' · partial list'}{x.skipped > 0 && ' · ' + x.skipped + ' skipped'}
    </span>)}</div>
    <p>Only visible rows and reviewed weeks are compared. Masked numbers can repeat. Check the full policy, insured and writer in Impact and ICM before changing a sale.</p>
    <ul className={c.cases}>{filtered.slice(0, limit).map((x, i) => <li key={i}>
      <div><strong>{x.source} · {x.tail ? '••••' + x.tail : 'No policy number'}</strong>
        <span className={c.warning}>{results[x.match]}</span></div>
      <div><strong>Impact · {x.status || 'Check source'}</strong><span>ICM · {x.icmStatus || 'Status unverified'}</span></div>
      <div><strong>{x.match === 'exact' ? 'Verify against the original reports.' : x.reason}</strong><span>{x.followUp}</span></div>
    </li>)}</ul>
    <div className={c.filters}><span role="status">{cases.length ? filtered.length ? Math.min(limit, filtered.length) + ' of ' + filtered.length + ' visible' :
      'No matches for this filter.' : 'No comparison available. Check the ICM weeks in your review.'}</span>
      {more > 0 && <button className="linkish" type="button" onClick={() => setLimit(limit + pageSize)}>Show {Math.min(more, pageSize)} more</button>}
      {(filter !== 'all' || query || limit > pageSize) && <button className="linkish" type="button" onClick={() => {
        setQuery(''); setFilter('all'); setLimit(pageSize);
      }}>Reset list</button>}
    </div>
  </>;
}

export function ProductionBridge({ review, saved, save, disabled, policies = false }: Controls & {
  review: BridgeReview | null; policies?: boolean;
}) {
  const [choice, setChoice] = useState<'reports' | 'months' | 'archive' | null>(null);
  const archive = Object.values(saved ?? {});
  const months = review?.months ?? [], reports = review?.reports ?? [];
  const tabs = [
    { id: 'reports', name: 'Pay & bonuses', n: reports.length },
    { id: 'months', name: 'Backend & renewals', n: months.length },
    { id: 'archive', name: 'Saved months', n: archive.length },
  ] as const;
  const view = choice ?? tabs.find(t => t.n)?.id ?? 'reports';
  if (policies) return <section className={'panel ' + c.panel} aria-label="Impact policy checks">
    <div className={c.heading}><div><h2>Impact policy checks</h2><p>Compare applications and MODs against reviewed ICM weeks.</p></div></div>
    <div className={c.content}><Policies cases={review?.cases ?? []} sources={review?.sources ?? []} /></div>
  </section>;
  return <section className={'panel ' + c.panel} aria-label="Statements">
    <div className={c.heading}><div><h2>Statements</h2><p>Payment amounts stay separate from production ALP. Only saved months remain after disconnecting.</p></div></div>
    <div className={c.nav} role="group" aria-label="Statement type">{tabs.map(t =>
      <button type="button" key={t.id} aria-pressed={view === t.id} onClick={() => setChoice(t.id)}>{t.name} <b>{t.n}</b></button>
    )}</div>
    <div className={c.content}>
      {view === 'reports' ? <Reports reports={reports} /> : view === 'months' ?
        <Monthly key="new" months={months} disabled={disabled} save={save} saved={saved} /> :
        archive.length ? <Monthly key="archive" months={archive} disabled={disabled} historyOnly /> :
        <p>After the prior ledger matches a release, use Save month under Backend &amp; renewals to keep a private copy.</p>}
    </div>
  </section>;
}
