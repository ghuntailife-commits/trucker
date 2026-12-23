'use client';
import { Assignment, useQueue, dueText } from './assignment';
import { eastern } from '../../src/coach/assignments';
import { useEffect, useState } from 'react';
import { reviewFor, type Meeting } from '../../src/coach/manager';
import { demoPresentations } from '../../src/meet/presDemo';
import { managerScores } from '../../src/live/managerScores';
import { LIVE } from '../../src/live/supabase';
import type { AgentSetting } from '../../src/team/agents';

const date = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'America/New_York',
});
const day = 86400000;
function sample(id: string, i: number, now: number): Meeting[] {
  const rows = demoPresentations(id, now);
  if (!i)
    return [
      ...rows.slice(0, 3),
      ...rows.slice(0, 3).map((m, j) => ({
        ...m,
        id: m.id + '-prior',
        at: now - (9 + j) * day,
        tags: {
          ...m.tags!,
          stages: m.tags!.stages?.map((s) => (s.stage === 'Whole life vs term' ? { ...s, score: 2 } : s)),
        },
      })),
    ];
  return rows.slice(0, i === 3 ? 1 : 3).map((m, j) => ({
    ...m,
    tags: {
      ...m.tags!,
      stages: m.tags!.stages?.map((s) =>
        !i
          ? s
          : {
              ...s,
              covered: s.covered || (i === 1 && s.stage === 'Benefit plans'),
              score: i === 1 && s.stage === 'Benefit plans' ? 2 + (j % 2) : s.covered ? 4 : 0,
              note:
                s.stage === 'Benefit plans'
                  ? 'Discussed price before asking what the family could afford.'
                  : '',
            },
      ),
    },
  }));
}
export function ManagerCoach({
  agents,
  now,
  open,
}: {
  agents: AgentSetting[];
  now: number;
  open: (agent: string, id: string) => void;
}) {
  const plans = useQueue(now);
  const [filmFirst, setFilmFirst] = useState(false);
  const [dueOnly, setDue] = useState(false);
  const [rows, setRows] = useState<Meeting[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [days, setDays] = useState(7);
  const [picked, pick] = useState('');
  const [only, setOnly] = useState(false);
  const active = agents.filter((a) => a.active !== false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    setRows(null);
    if (!LIVE) {
      setRows(active.flatMap((a, i) => sample(a.id, i, now)));
      return;
    }
    managerScores(now)
      .then((r) => {
        if (alive) setRows(r);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed)
    return (
      <div className="empty">
        Couldn’t load the team.{' '}
        <button className="btn" onClick={() => setReload(reload + 1)}>
          Retry
        </button>
      </div>
    );
  if (!rows) return <div className="empty">Loading team scorecards…</div>;
  const all = active.map((a) => ({ a, ...reviewFor(a.id, rows, now - days * day, now) }));
  const queue = all.filter((x) => x.focus);
  const due = all.filter((x) => plans.queue.some((p) => p.agent === x.a.id && p.due <= eastern(now)));
  const list = dueOnly ? due : only ? queue : all;
  const current = list.find((x) => x.a.id === picked) ?? list.find((x) => x.focus) ?? list[0];
  const f = current?.focus;
  const first = f?.low[0];
  const total = all.reduce((n, x) => n + x.meetings.length, 0);
  const sold = all.reduce((n, x) => n + x.sold, 0);
  const bins = Array.from({ length: days === 7 ? 7 : 6 }, () => ({ count: 0, sold: 0 }));
  const step = (days * day) / bins.length;
  for (const x of all)
    for (const m of x.meetings) {
      const bin = bins[Math.min(bins.length - 1, Math.floor((m.at - now + days * day) / step))];
      bin.count++;
      if (m.tags?.presOutcome === 'Sold') bin.sold++;
    }
  const peak = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div className="ch coachDesk managerDesk">
      <div className="chrow">
        <div>
          <h2>Team overview</h2>
          <span className="muted">
            {total} Meet presentations · {active.length} active agents
          </span>
        </div>
        <div className="seg mini">
          {[7, 30].map((n) => (
            <button
              key={n}
              className={days === n ? 'on' : ''}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              Last {n} days
            </button>
          ))}
        </div>
      </div>
      <section className="chcard teamOverview" aria-label="Team performance">
        <div className="teamFacts">
          <div>
            <span>Presented</span>
            <b>{total}</b>
            <small>{active.length} agents</small>
          </div>
          <div>
            <span>Sold</span>
            <b>{sold}</b>
            <small>{total ? Math.round((sold / total) * 100) + '% close rate' : 'No sessions'}</small>
          </div>
          <div>
            <span>Review</span>
            <b>{queue.length}</b>
            <small>Flagged</small>
          </div>
          <div>
            <span>Due now</span>
            <b>{plans.failed ? '—' : due.length}</b>
            <small>Follow-ups</small>
          </div>
        </div>
        <div className="teamPlot">
          <div className="chrow">
            <b>{days === 7 ? '24h periods' : '5-day periods'}</b>
            <small>
              Presented / <strong>Sold</strong> · end date
            </small>
          </div>
          <div className="plotColumns">
            {bins.map((b, i) => (
              <div
                key={i}
                title={
                  'Period ending ' +
                  new Date(now - (bins.length - 1 - i) * step).toLocaleString('en-US', {
                    timeZone: 'America/New_York',
                  }) +
                  ' ET'
                }
              >
                <span>
                  {b.count} / <strong>{b.sold}</strong>
                </span>
                <div className="barWell">
                  <i style={{ height: (100 * b.count) / peak + '%' }} />
                  <i style={{ height: (100 * b.sold) / peak + '%' }} />
                </div>
                <small>{date.format(now - (bins.length - 1 - i) * step)}</small>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div className="managerGrid">
        <section className="chcard roster">
          <div className="chrow">
            <b>Agents</b>
            <button
              className="btn sm"
              aria-pressed={only}
              onClick={() => {
                setOnly(!only);
                setDue(false);
              }}
            >
              {only ? 'Show all' : 'Review only · ' + queue.length}
            </button>
          </div>
          {plans.failed ? (
            <button className="btn" onClick={plans.reload}>
              Retry follow-ups
            </button>
          ) : (
            <button
              className="dueFilter"
              aria-pressed={dueOnly}
              onClick={() => {
                setDue(!dueOnly);
                setOnly(false);
              }}
            >
              {dueOnly ? 'Show all agents' : 'Follow-ups due'} <b>{due.length}</b>
            </button>
          )}
          {!list.length && (
            <p>{dueOnly ? 'No follow-ups due.' : 'No recurring issues found in this period.'}</p>
          )}
          {!!list.length && (
            <select
              aria-label="Choose agent"
              className="pickAgent"
              value={current.a.id}
              onChange={(e) => pick(e.target.value)}
            >
              {list.map((x) => (
                <option key={x.a.id} value={x.a.id}>
                  {x.a.name} · {x.meetings.length} presented · {x.sold} sold
                </option>
              ))}
            </select>
          )}
          {list.map((x) => (
            <button
              key={x.a.id}
              aria-pressed={x === current}
              className="agentChoice"
              onClick={() => pick(x.a.id)}
            >
              <span>
                <b>{x.a.name}</b>
                {x.focus && <em className="reviewTag">Review</em>}
                {plans.queue
                  .filter((p) => p.agent === x.a.id)
                  .map((p) => (
                    <small className={p.due <= eastern(now) ? 'dueNow' : ''} key={p.id}>
                      {dueText(p, now)} · {p.logs.length}/{p.target}
                    </small>
                  ))}
                <small>{x.focus?.stage ?? (x.scored ? 'No recurring issue' : 'More data needed')}</small>
              </span>
              <span>
                {x.meetings.length} presented<small>{x.sold} sold</small>
              </span>
            </button>
          ))}
        </section>
        {current && (
          <div className="planStack" data-review={filmFirst}>
            <div className="seg switchPlan">
              <button
                className={!filmFirst ? 'on' : ''}
                aria-pressed={!filmFirst}
                onClick={() => setFilmFirst(false)}
              >
                Assignment
              </button>
              <button
                className={filmFirst ? 'on' : ''}
                aria-pressed={filmFirst}
                onClick={() => setFilmFirst(true)}
              >
                One-on-one
              </button>
            </div>
            <Assignment
              key={current.a.id}
              manage
              name={current.a.name}
              agent={current.a.id}
              now={now}
              rows={rows}
              suggested={f?.stage}
              changed={plans.reload}
            />
            <section className="chcard managerReview">
              <div className="cheye">One-on-one · {current.a.name}</div>
              {f && first ? (
                <>
                  <h2>{f.stage}</h2>
                  <p>
                    {f.low.length} of {f.examples.length} scored presentations received 3/5 or below on this
                    stage.
                  </p>
                  <div className="scorePlot">
                    <b>Recent stage scores</b>
                    <div className="plotColumns">
                      {f.examples
                        .slice(0, 6)
                        .reverse()
                        .map((x) => (
                          <div key={x.meeting.id}>
                            <span>{x.score}/5</span>
                            <div className="barWell">
                              <i
                                style={{
                                  height: x.score * 20 + '%',
                                  background: x.score > 3 ? 'var(--green)' : 'var(--accent)',
                                }}
                              />
                            </div>
                            <small>{date.format(x.meeting.at)}</small>
                          </div>
                        ))}
                    </div>
                  </div>
                  <div className="coachExample">
                    <b>AI observation · {date.format(first.meeting.at)}</b>
                    {first.note || 'Review this stage in the presentation.'}
                  </div>
                  <p>
                    <b>Practice together</b>
                  </p>
                  <p>
                    Replay the {f.stage.toLowerCase()} section. Ask {current.a.name.split(' ')[0]} what they
                    heard from the client, then rehearse a second approach.
                  </p>
                  <div className="deskButtons">
                    <button className="btn primary" onClick={() => open(current.a.id, first.meeting.id)}>
                      Review film · {date.format(first.meeting.at)}
                    </button>
                    {f.low[1] && (
                      <button className="btn" onClick={() => open(current.a.id, f.low[1].meeting.id)}>
                        Compare · {date.format(f.low[1].meeting.at)}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p>
                  {current.scored
                    ? 'No repeated low scores in this period.'
                    : 'Wait for three scored presentations covering the same stage before drawing a conclusion.'}
                </p>
              )}
              {current.strong && (
                <p className="strength">
                  <b>Recognize</b> · {current.strong.stage} averaged {current.strong.avg.toFixed(1)}/5 across{' '}
                  {current.strong.examples.length} presentations.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
      <details className="chcard">
        <summary>How are reviews suggested?</summary>
        <p>
          These suggestions use saved AI scorecards. A stage needs three scores, at least two at 3/5 or lower,
          and an average below 4. Skipped stages are excluded. Sales reflect the meeting summary. Confirm the
          context in Game Film before giving feedback.
        </p>
      </details>
    </div>
  );
}
