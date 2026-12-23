'use client';
import { useEffect, useState } from 'react';
import { db, LIVE } from '../../src/live/supabase';
import { changePlan, createPlan, eastern, progress, type Plan } from '../../src/coach/assignments';
import { PRES_STAGES, type PresStage } from '../../src/meet/present';
import type { Meeting } from '../../src/coach/manager';

const day = 86400000;
const short = (s: string) =>
  new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dueText = (p: Plan, t: number) =>
  p.due === eastern(t) ? 'Due today' : (p.due < eastern(t) ? 'Overdue · ' : 'Follow up ') + short(p.due);
const demo = new Map<string, Plan[]>();
function sample(agent: string, now: number) {
  if (!demo.has(agent)) {
    const p = createPlan(
      {
        agent,
        stage: 'Whole life vs term',
        task: 'Explain the difference in 30 seconds, then ask the member to describe what happens when they leave work.',
        target: 5,
        due: eastern(now),
      },
      now - 7 * day,
      'sample',
    );
    demo.set(agent, agent === 'a' ? [{ ...p, logs: [now - 3 * day, now - 2 * day, now - day] }] : []);
  }
  return demo.get(agent)!;
}
async function send(body: object) {
  const { data } = await db().auth.getSession();
  if (!data.session) throw Error();
  const r = await fetch('/api/coach/assignments', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export function useQueue(now: number) {
  const [queue, set] = useState<Plan[]>([]);
  const [failed, fail] = useState(false);
  const [index, refresh] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () =>
      LIVE ? await send({ action: 'queue', agent: 'all' }) : sample('a', now).filter((x) => !x.closed);
    load()
      .then((data) => {
        if (alive) {
          set(data);
          fail(false);
        }
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
    };
  }, [index]);
  return { queue, failed, reload: () => refresh((n) => n + 1) };
}
export function Assignment({
  agent,
  name,
  now,
  rows,
  manage = false,
  suggested,
  changed,
}: {
  agent: string;
  name?: string;
  now: number;
  rows: Meeting[];
  manage?: boolean;
  suggested?: PresStage;
  changed?: () => void;
}) {
  const [plans, set] = useState<Plan[] | null>(null);
  const [busy, lock] = useState(false);
  const [error, warn] = useState('');
  const [mode, show] = useState('');
  const [index, retry] = useState(0);
  useEffect(() => {
    let alive = true;
    const read = async () => (LIVE ? await send({ agent, action: 'read' }) : sample(agent, now));
    read()
      .then((data) => {
        if (alive) set(data);
      })
      .catch(() => {
        if (alive) warn('Couldn’t load assignments.');
      });
    return () => {
      alive = false;
    };
  }, [agent, index]);
  const p = plans?.find((x) => !x.closed);
  const past = plans?.filter((x) => x.closed).slice(0, 10) ?? [];
  async function save(action: string, fields: Partial<Plan> = {}) {
    if (busy) return;
    lock(true);
    try {
      const updated: Plan = LIVE
        ? await send({ ...fields, action, agent, id: p?.id, version: p?.version })
        : action === 'create'
          ? createPlan({ ...fields, agent }, now, crypto.randomUUID())
          : changePlan(p!, action, now, manage, manage ? 'manager' : agent, fields.due);
      const next = [updated, ...(plans ?? []).filter((x) => x.id !== updated.id)];
      if (!LIVE) demo.set(agent, next);
      set(next);
      show('');
      changed?.();
    } catch (e) {
      warn(
        e instanceof Error && e.message === '409'
          ? 'This assignment changed elsewhere.'
          : 'Couldn’t confirm the update.',
      );
    } finally {
      lock(false);
    }
  }
  if (error)
    return (
      <p role="alert">
        {error}{' '}
        <button
          className="btn"
          onClick={() => {
            warn('');
            set(null);
            show('');
            retry((i) => i + 1);
            changed?.();
          }}
        >
          Reload assignment
        </button>
      </p>
    );
  if (!plans) return <small>Checking assignments…</small>;
  if (!p && !manage && !past.length) return null;
  const today = eastern(now);
  return (
    <section className="chcard practicePlan" aria-label="Coaching assignment">
      <div className="chrow">
        <div className="cheye">{manage ? 'Assignment · ' + name : 'Your assignment'}</div>
        {p ? (
          <strong className={p.due <= today ? 'dueNow' : ''}>{dueText(p, now)}</strong>
        ) : (
          manage &&
          !mode && (
            <button className="btn primary" onClick={() => show('create')}>
              Assign practice
            </button>
          )
        )}
      </div>
      {p && (
        <>
          <h2>{p.stage}</h2>
          <p>{p.task}</p>
          <div className="practiceNumbers">
            <div>
              <small>Practice logged</small>
              <b aria-live="polite">
                {p.logs.length} of {p.target}
              </b>
              <progress aria-label="Practice logged" value={p.logs.length} max={p.target} />
            </div>
            {progress(p, rows, now).map((g, i) => (
              <div key={i}>
                <small>{i ? 'Since assignment' : 'Before assignment'}</small>
                <b>{g.mean ? g.mean + ' / 5' : g.count + ' of 3'}</b>
                {g.mean ? (
                  <progress
                    aria-label={i ? 'Average since assignment' : 'Average before assignment'}
                    max={5}
                    value={Number(g.mean)}
                  />
                ) : (
                  <small>Scored meetings</small>
                )}
              </div>
            ))}
          </div>
          <small>
            Scores use the latest three meetings covering this stage on each side of{' '}
            {short(eastern(p.created))}, within 30 days.
          </small>
          {!mode && (
            <div className="deskButtons">
              {manage ? (
                <>
                  <button className="btn primary" onClick={() => show('close')}>
                    Review progress
                  </button>
                  <button className="btn" onClick={() => show('move')}>
                    Reschedule
                  </button>
                </>
              ) : (
                <>
                  {p.logs.length < p.target ? (
                    <button disabled={busy} className="btn primary" onClick={() => save('log')}>
                      Log practice
                    </button>
                  ) : (
                    <b>Ready for review</b>
                  )}
                  {!!p.logs.length && (
                    <button className="btn" disabled={busy} onClick={() => save('undo')}>
                      Undo last
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
      {mode === 'close' && (
        <div>
          <p>
            Close this assignment with {p?.logs.length} of {p?.target} practices logged? The record stays in
            history.
          </p>
          <div className="deskButtons">
            <button className="btn primary" disabled={busy} onClick={() => save('close')}>
              Confirm close
            </button>
            <button className="btn" disabled={busy} onClick={() => show('')}>
              Keep open
            </button>
          </div>
        </div>
      )}
      {(mode === 'create' || mode === 'move') && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            const due = String(d.get('due'));
            save(
              mode,
              mode === 'move'
                ? { due }
                : {
                    due,
                    stage: d.get('stage') as PresStage,
                    task: String(d.get('task')).trim(),
                    target: Number(d.get('target')),
                  },
            );
          }}
        >
          {!p && (
            <>
              <label>
                Presentation stage
                <select name="stage" defaultValue={suggested}>
                  {PRES_STAGES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Practice instructions
                <textarea
                  name="task"
                  required
                  maxLength={400}
                  rows={3}
                  placeholder="Write one specific drill. Leave out client details."
                  onChange={(e) => e.target.setCustomValidity(e.target.value.trim() ? '' : 'Enter a drill.')}
                />
              </label>
              <label>
                Practice goal
                <input type="number" name="target" defaultValue={3} min={1} max={25} required />
              </label>
            </>
          )}
          <label>
            Follow-up date (Eastern)
            <input
              type="date"
              min={today}
              name="due"
              required
              defaultValue={p && p.due >= today ? p.due : eastern(now + 7 * day)}
            />
          </label>
          <div className="deskButtons">
            <button className="btn primary" disabled={busy}>
              {p ? 'Save date' : 'Assign to agent'}
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => show('')}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {!!past.length && (
        <details>
          <summary>Recent assignments ({past.length})</summary>
          {past.map((x) => (
            <p key={x.id}>
              <b>
                {x.stage} · {x.logs.length}/{x.target}
              </b>{' '}
              · Closed {short(eastern(x.closed!))}
              <br />
              {x.task}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
export { dueText };
