'use client';
import { useMemo, useState, useContext } from 'react';
import { buckets, production, totals, type Interval } from '../../src/reports/production';
import type { Range } from '../../src/reports/results';
import type { SaleRecord } from '../../src/rules/results';
import type { LogEvent } from '../../src/rules/types';
import { TZ, TZ_ABBR } from './shared';
import { AgentOf } from './results';
import s from './production.module.css';

const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—');
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: TZ });
const label = (t: number) => date.format(t);

export function Production({
  sales,
  log,
  range,
  goal,
  open,
  team,
}: {
  sales: SaleRecord[];
  log: LogEvent[];
  range: Range;
  goal: number;
  team: boolean;
  open: (title: string, match: (sale: SaleRecord) => boolean) => void;
}) {
  const name = useContext(AgentOf);
  const report = useMemo(() => production(sales, log, range), [sales, log, range]);
  const { total, standard, trial, closes, policies, activity: a, rows } = report;
  const [interval, setInterval] = useState<Interval>(range.to - range.from > 90 * 86400000 ? 'Month' : 'Day');
  const bars = useMemo(() => buckets(rows, range, interval, TZ), [rows, range, interval]);
  const peak = bars.reduce((v, b) => Math.max(v, b.total), 0);
  const inspect = (title: string, items: SaleRecord[]) => {
    const selected = new Set(items);
    open(title, (x) => selected.has(x));
  };
  const [byAgent, setByAgent] = useState(false);
  const groups = useMemo(() => {
    if (!team || !byAgent) return report.sources;
    const groups = new Map<string, SaleRecord[]>();
    for (const row of rows) {
      const id = row.contactId.split(':')[0];
      const items = groups.get(id) ?? [];
      items.push(row);
      groups.set(id, items);
    }
    return Array.from(groups, ([id, items]) => ({
      label: name(items[0].contactId),
      items,
      ...totals(items),
      id,
    })).sort((a, b) => b.total - a.total);
  }, [report, rows, team, byAgent, name]);
  const activity = [
    ['Dials', a.dials, 'Attempts'],
    ['Connects', a.connects, pct(a.connects, a.dials) + ' of dials'],
    ['Scheduled', a.scheduled, pct(a.scheduled, a.connects) + ' of connects'],
    ['Presented', a.presented, 'Meetings'],
    ['No-shows', a.noShows, 'Recorded'],
    ['Closes', closes, pct(closes, a.presented) + ' of presented'],
  ] as const;
  return (
    <section aria-label="Production dashboard" className={'span4 ' + s.dashboard}>
      <div className={s.hero}>
        <div>
          <span className={s.cap}>{team ? 'Team' : 'Personal'} ALP</span>
          <h2>{money(total)}</h2>
          <button className={s.link} disabled={!policies} onClick={() => inspect('Production', rows)}>
            {closes} {closes === 1 ? 'close' : 'closes'} · {policies} {policies === 1 ? 'policy' : 'policies'}{' '}
            {policies ? '· View sales' : ''}
          </button>
        </div>
        {(['Standard', 'Trial'] as const).map((kind, i) => (
          <button
            key={kind}
            className={s.metric}
            disabled={!rows.some((x) => x.alpType === kind)}
            onClick={() =>
              inspect(
                kind + ' ALP',
                rows.filter((x) => x.alpType === kind),
              )
            }
          >
            <span>
              <i className={i ? s.trial : s.standard} />
              {kind}
            </span>
            <strong>{money(i ? trial : standard)}</strong>
            <small>{pct(i ? trial : standard, total)} of ALP</small>
          </button>
        ))}
        {goal > 0 && (
          <div className={s.goal}>
            <span>Production goal · {money(goal)}</span>
            <strong>{pct(total, goal)}</strong>
            <progress aria-label="Production goal" value={Math.min(total, goal)} max={goal} />
            <small>{goal <= total ? 'Goal reached' : money(goal - total) + ' remaining'}</small>
          </div>
        )}
      </div>
      <div className={s.grid}>
        <article className={s.card}>
          <header>
            <h3>ALP trend</h3>
            <div className="seg mini">
              {(['Day', 'Week', 'Month'] as const).map((k) => (
                <button
                  key={k}
                  aria-pressed={interval === k}
                  className={interval === k ? 'on' : ''}
                  onClick={() => setInterval(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          </header>
          <div className={s.legend}>
            <span>
              <i className={s.standard} />
              Standard
            </span>
            <span>
              <i className={s.trial} />
              Trial
            </span>
            <span>
              {interval === 'Month'
                ? 'Production months'
                : interval === 'Week'
                  ? 'Weeks start Monday'
                  : TZ_ABBR}
            </span>
          </div>
          <div className={s.plot}>
            <div className={s.axis}>
              {[1, 0.5, 0].map((x) => (
                <span key={x}>
                  {(x * peak).toLocaleString('en-US', {
                    style: 'currency',
                    currency: 'USD',
                    notation: 'compact',
                    maximumFractionDigits: 1,
                  })}
                </span>
              ))}
            </div>
            <div className={s.scroll}>
              <div className={s.chart} style={{ minWidth: bars.length * (interval === 'Day' ? 32 : 88) }}>
                {bars.map((b, i) => {
                  const title =
                    b.month ||
                    (interval === 'Week' ? label(b.from) + ' – ' + label(b.to - 1) : label(b.from));
                  const tip = title + ' · ' + money(b.total) + ' · ' + b.closes + ' closes';
                  return (
                    <button
                      key={b.from}
                      title={tip}
                      aria-label={tip}
                      disabled={!b.policies}
                      onClick={() => inspect(title, b.items)}
                    >
                      <span className={s.stack}>
                        <span className={s.trial} style={{ height: (b.trial / (peak || 1)) * 100 + '%' }} />
                        <span
                          className={s.standard}
                          style={{ height: (b.standard / (peak || 1)) * 100 + '%' }}
                        />
                      </span>
                      <small>
                        {interval === 'Month'
                          ? b.month
                          : interval === 'Week' || bars.length <= 5 || i % 3 === 0
                            ? label(b.from)
                            : ' '}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <footer>
            {!policies ? (
              'No sales recorded in this period.'
            ) : (
              <>
                Peak {interval.toLowerCase()} · {money(peak)} <span>Choose a bar to see sales</span>
              </>
            )}
          </footer>
        </article>
        <article className={s.card}>
          <header>
            <h3>{team && byAgent ? 'Agent ALP' : 'Sale sources'}</h3>
            {team && (
              <button className="linkish" onClick={() => setByAgent(!byAgent)}>
                {byAgent ? 'By source' : 'By agent'}
              </button>
            )}
          </header>
          <div className={s.sources}>
            {groups.map((g, i) => (
              <button key={i} onClick={() => inspect(g.label, g.items)}>
                <span>{g.label}</span>
                <b>{money(g.total)}</b>
                <span className={s.track}>
                  <span style={{ width: total ? (g.total / total) * 100 + '%' : 0 }} />
                </span>
                <small>
                  {g.closes} {g.closes === 1 ? 'close' : 'closes'}
                </small>
              </button>
            ))}
            {!groups.length && <p>No sales in this period.</p>}
          </div>
          <footer>{team && byAgent ? 'Agents with recorded sales' : 'Saved source or list at sale'}</footer>
        </article>
      </div>
      <article className={s.card}>
        <header>
          <h3>Activity & conversion</h3>
          <span className="hint">Period totals</span>
        </header>
        <div className={s.activity}>
          {activity.map(([title, value, hint]) => (
            <div key={title}>
              {title}
              <strong>{value.toLocaleString('en-US')}</strong>
              <small>{hint.startsWith('—') ? '—' : hint}</small>
            </div>
          ))}
        </div>
        <footer>
          Activity uses event dates. Closes and ALP use production dates. Follow-ups can cross periods.
        </footer>
      </article>
      <details>
        <summary>How Dispatch counts production</summary>
        Spouse policies add ALP without a second close. {report.excluded} policies marked No prod contribute
        $0. Only explicitly tagged referrals are labeled Referral. Missing sources stay unspecified. Rates
        compare period totals and can exceed 100%. Goal progress uses total ALP for the current production
        month.
      </details>
    </section>
  );
}
