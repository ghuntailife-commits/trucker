'use client';

import { useMemo, useState } from 'react';
import { dayText, dayTextY, usd } from '../../src/productionPilot/basics';
import { comparePolicies, reviewedPolicies, type IcmSnapshots, type WeeklyPreview, type WgbPreview } from '../../src/productionPilot/icmPreview';
import type { Pilot } from '../../src/productionPilot/view';
import c from './icmComparison.module.css';

const reports = { advance: 'Weekly Advance Details', submit: 'Weekly Submit', wgb: 'WGB bonus', history: 'Policy history' };
type Source = keyof typeof reports;
type Actions = { pilot: Pilot; open: (person: string) => void; disabled: boolean };
type Archive = ReturnType<typeof reviewedPolicies>;
const rate = (bps: number) => (bps / 100).toFixed(2) + '%';
const tone = (n: number) => n < 0 ? c.down : n > 0 ? c.up : '';
const fits = (q: string, ...values: string[]) => values.join(' ').toLowerCase().includes(q.trim().toLowerCase());
// The ICM year and week identify a statement, even when the printed day falls in December.
function week(r: WeeklyPreview) {
  const [, year, n] = /^(\d{4}), Week (\d+),/i.exec(r.period)!;
  return Number(year) * 100 + Number(n);
}

function Bonus({ report: x }: { report: WgbPreview }) {
  return <>
    <p className={c.meta}>{x.month} · {x.period}</p>
    <dl className={c.figures}>
      <div><dt>MTD net ALP</dt><dd>{usd(x.net)}</dd></div>
      <div><dt>Bonus MTD net</dt><dd>{usd(x.eligible)}</dd></div>
      <div><dt>Bonus weekly net</dt><dd>{usd(x.weekly)}</dd></div>
      <div><dt>Benchmark</dt><dd>{usd(x.benchmark)}</dd></div>
      <div><dt>Official {x.qualityType}</dt><dd>{rate(x.qualityBps)}</dd></div>
      <div><dt>Quality adjustment</dt><dd>{rate(x.adjustmentBps)}</dd></div>
      <div><dt>Bonus payment</dt><dd>{usd(x.paid)}</dd></div>
    </dl>
    <p className={c.meta}>The latest WGB report supplies these figures. Use its bonus amounts to check eligibility separately from production.</p>
  </>;
}

function Weekly({ pilot, report, open, disabled, archive }: Actions & { report: WeeklyPreview; archive: Archive }) {
  const [query, search] = useState(''), [filter, choose] = useState('');
  // A policy that changed identity between weeks must never offer a shortcut to a sale.
  const rows = useMemo(() => comparePolicies(pilot, report).map(r => archive.conflicts.includes(r.row.policy.toUpperCase())
    ? { ...r, saved: null, match: 'review' as const, reason: 'Insured or writer differs across reports.' } : r), [pilot, report, archive]);
  const lines = rows.flatMap(row => row.events.map((entry, index) => ({ ...entry, index, row })));
  const advance = report.source === 'advance';
  const matched = rows.filter(r => r.match === 'policy').length;
  const delta = lines.map(({ event: e }) => 'impact' in e ? e.impact : 0);
  const positive = delta.reduce((n, d) => n + Math.max(0, d), 0), negative = delta.reduce((n, d) => n + Math.min(0, d), 0);
  const held = 'Business in Hold Queue', released = 'Released from Hold Queue', immediate = 'Immediate Release';
  const count = (label: string) => lines.filter(x => x.event.section === label).length;
  const shown = lines.filter(({ row: r, event: e }) => {
    if (!fits(query, r.row.person, r.row.policy, r.saved?.name ?? '', e.section, e.type, e.trailer)) return false;
    if (filter === 'check') return r.match !== 'policy';
    if (!filter || filter === e.section) return true;
    return 'impact' in e && filter === (e.impact > 0 ? 'plus' : e.impact < 0 ? 'minus' : 'zero');
  });
  if (!rows.length) return <p className={c.empty}>No personal policies were verified in this report. Select a different week or check your payee in ICM.</p>;
  return <>
    <dl className={c.figures}>
      <div><dt>Personal policies</dt><dd>{rows.length}</dd></div>
      {advance ? <>
        <div><dt>Positive entries</dt><dd className={tone(positive)}>{usd(positive, true)}</dd></div>
        <div><dt>Negative entries</dt><dd className={tone(negative)}>{usd(negative)}</dd></div>
        <div><dt>Net ALP change</dt><dd>{usd(positive + negative, true)}</dd></div>
      </> : <>
        <div><dt>Hold queue entries</dt><dd>{count(held)}</dd></div>
        <div><dt>Released from hold</dt><dd>{count(released)}</dd></div>
        <div><dt>Immediate releases</dt><dd>{count(immediate)}</dd></div>
      </>}
    </dl>
    <p className={c.meta}>{advance
      ? 'Totals cover this week’s production changes. See Statements for cash advances.'
      : 'Each line shows the submission status that week. Check Policy history for a later release and Advance Details for credit.'}</p>
    <div className={c.tools}>
      <span aria-live="polite">{matched} of {rows.length} policies matched · {shown.length} of {lines.length} entries</span>
      <input aria-label="Search weekly policies" placeholder="Name, policy or code" type="search" value={query} onChange={e => search(e.target.value)} />
      <select aria-label="Filter weekly entries" value={filter} onChange={e => choose(e.target.value)}>
        <option value="">All entries</option>
        <option value="check">Check match</option>
        {advance ? <>
          <option value="minus">Negative entries</option><option value="plus">Positive entries</option><option value="zero">Zero entries</option>
        </> : <><option value={held}>Held</option><option value={released}>Released from hold</option><option value={immediate}>Immediate release</option></>}
      </select>
    </div>
    {!shown.length ? <p className={c.empty}>No matching entries. <button className="linkish" onClick={() => { search(''); choose(''); }}>Reset filters</button></p> : <>
      <div aria-hidden className={c.cols}><span>Insured / policy</span><span>Report entry</span><span className={c.amount}>{advance ? 'Production' : 'Annualized ALP'}</span><span className={c.match}>Dispatch match</span></div>
      <ul className={c.list}>{shown.map(({ row: { row, saved, match, reason }, event: e, index, action, comparison }) => (
        <li key={row.policy + '|' + index}>
          <details>
            <summary className={c.cols}>
              <span><strong>{row.person}</strong><small>{row.policy}</small></span>
              <span className={c.event}>{e.section}<small>{[e.type, e.line, e.trailer].filter(Boolean).join(' · ')}</small></span>
              <span className={c.amount}>{'impact' in e
                ? <><strong className={tone(e.impact)}>{usd(e.impact, true)}</strong><small>Run {dayText(e.run)}</small></>
                : <><strong>{usd(e.alp)}</strong><small>Submitted {dayText(e.submitted)}</small></>}</span>
              <span className={c.match}><b className={match === 'policy' ? c.confirmed : c.check}>{match === 'policy' ? 'Matched' : match === 'possible' ? 'Possible sale' : 'Check match'}</b></span>
            </summary>
            <div className={c.detail}>
              <strong>{reason}</strong>
              {saved && <div>{saved.name} · {usd(saved.original)} original ALP · {saved.status}</div>}
              {'impact' in e ? <div>Run {dayTextY(e.run)} · {usd(e.alp)} annualized{e.plan && ' · ' + e.plan}</div>
                : <div>Submitted {dayTextY(e.submitted)}{e.run && ' · Production date ' + dayTextY(e.run)}</div>}
              {action && <div>{action}</div>}
              {comparison && match === 'policy' && <div>{comparison}</div>}
            </div>
          </details>
          {saved && <button disabled={disabled} className={'linkish ' + c.open} onClick={() => open(saved.id)}>{match === 'possible' ? 'Review sale' : 'Open sale'}</button>}
        </li>
      ))}</ul>
    </>}
  </>;
}

function History({ archive }: { archive: Archive }) {
  const [query, search] = useState('');
  const recurring = archive.trails.filter(t => t.visits.length > 1);
  const shown = recurring.filter(t => fits(query, t.person, t.policy));
  return <>
    <div className={c.tools}>
      <span>Policies appearing on multiple reports · {shown.length} of {recurring.length}</span>
      <input aria-label="Search policy history" type="search" placeholder="Name or policy" value={query} onChange={e => search(e.target.value)} />
    </div>
    {archive.conflicts.length > 0 && <p className={c.meta}>Different names or writers prevented a combined history for {archive.conflicts.join(', ')}.</p>}
    {!shown.length && <p className={c.empty}>{query ? 'No matching policy history.' : 'Preview another week in the ICM archive to trace the same policy across reports.'}</p>}
    <ul className={c.list}>{shown.map(t => <li key={t.policy}><details>
      <summary className={c.trail}><strong>{t.person} · {t.policy}</strong><span>{t.visits.length} reports</span></summary>
      <div className={c.detail}>{t.visits.map(visit => <div key={visit.period + visit.source} className={c.visit}>
        <strong>{visit.period} · {reports[visit.source]}</strong>
        {visit.events.map((e, i) => <div key={i}>
          {e.section} · {e.type}{e.trailer && ' · ' + e.trailer} · {'impact' in e
            ? <>Run {dayTextY(e.run)} · <strong className={tone(e.impact)}>{usd(e.impact, true)} production</strong></>
            : <>Submitted {dayTextY(e.submitted)} · {usd(e.alp)} annualized</>}
        </div>)}
      </div>)}</div>
    </details></li>)}</ul>
  </>;
}

export function IcmComparison({ data, temporary, clear, ...actions }: Actions & { data: IcmSnapshots; temporary: IcmSnapshots; clear: () => void }) {
  const [choice, setChoice] = useState<Source | null>(null), [period, setPeriod] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const archive = useMemo(() => reviewedPolicies(data), [data]);
  const weeks = data.history ?? [data.advance, data.submit].filter((r): r is WeeklyPreview => !!r);
  const enabled = (s: Source) => s === 'wgb' ? !!data.wgb : s === 'history' ? !!weeks.length : weeks.some(x => x.source === s);
  const options = Object.keys(reports) as Source[];
  const source = choice && enabled(choice) ? choice : options.find(enabled);
  const available = weeks.filter(r => r.source === source).sort((a, b) => week(b) - week(a));
  const selected = available.find(x => week(x) === period) ?? available[0];
  const paired = selected && weeks.find(other => other.source !== selected.source && week(other) === week(selected));
  const temp = temporary.history ?? [];
  const saved = Object.keys(actions.pilot.doc.weekly ?? {}).length;
  const isPreview = !!selected && temp.some(w => week(w)===week(selected) && w.source===selected.source);
  const counterpart = selected?.source === 'submit' ? 'advance' : 'submit';
  return <section className={'panel ' + c.panel} aria-label="Private weekly reports">
    <div className={c.top}>
      <h2>Weekly reports</h2>
      {source && <select aria-label="Report" value={source} onChange={e => setChoice(e.target.value as Source)}>
        {options.map(s => <option key={s} value={s} disabled={!enabled(s)}>{reports[s]}</option>)}
      </select>}
      {selected && <select aria-label="Week" value={week(selected)} onChange={e => setPeriod(Number(e.target.value))}>
        {available.map(r => <option key={week(r)} value={week(r)}>{r.period}</option>)}
      </select>}
    </div>
    {!source && <div className={c.empty}>
      <strong>No weekly reports in this session</strong>
      <p>Connect Dispatch Assistant. Open Weekly Submit or Weekly Advance Details in ICM and run the archive catch-up to save past weeks, or preview one report.</p>
    </div>}
    {selected && <div className={c.coverage}>
      <strong>{isPreview ? 'Temporary preview' : 'Saved in Dispatch'}</strong>
      {paired ? <button className="linkish" onClick={() => { setPeriod(week(selected)); setChoice(counterpart); }}>
        See {reports[counterpart]} for the same week →</button> :
        <span>{reports[counterpart]} is missing for this week. Preview it in the assistant to compare.</span>}
      {period && week(selected) !== period ? <span>Showing the latest available week for this report.</span> : null}
    </div>}
    {selected && <Weekly key={selected.source + selected.period} report={selected} archive={archive} {...actions} />}
    {source === 'wgb' && data.wgb && <Bonus report={data.wgb} />}
    {source === 'history' && <History archive={archive} />}
    {saved>0 && <div className={c.foot}>{saved} saved weekly {saved===1?'report':'reports'} · Matches use your current sales. A match never posts a credit.</div>}
    {source && (!!temp.length || !!temporary.wgb) && <div className={c.foot}>
      {confirm ? <>
        <span>Clear all temporary ICM and Impact comparisons? Saved records will stay.</span>
        <button className="btn sm" onClick={() => setConfirm(false)}>Cancel</button>
        <button className="btn sm danger" disabled={actions.disabled} onClick={() => { setConfirm(false); clear(); }}>Clear previews</button>
      </> : <>
        <span>Temporary previews clear on disconnect. Saved weeks remain in Dispatch.</span>
        <button className="linkish" disabled={actions.disabled} onClick={() => setConfirm(true)}>Clear comparisons</button>
      </>}
    </div>}
  </section>;
}
