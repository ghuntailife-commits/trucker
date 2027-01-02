'use client';
// The new agent path, and the manager's view: who practiced, who is improving, who is ready for live calls.
import { Fragment, useCallback, useEffect, useState } from 'react';
import { KINDS, KIND_LABEL, PHASES, type Kind, type PathStep, type PathState, type StepView, type TeamEntry, type TrainSettings } from '../../src/training/record';
import { changePath, loadTeam, saveTrainSettings } from '../../src/live/trainingClient';
import { mmss, tone, type Tool } from './trainingParts';
import s from './training.module.css';

const day = (t: number) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(t);
export const since = (t: number | null, now: number) => { if (t == null) return 'Never'; const d = Math.floor((now - t) / 86_400_000); return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : d < 14 ? `${d} days ago` : day(t); };

/** The steps, in order, with what is left on each. onGo: the agent's own. onTick: the manager's. */
export function PathList({ steps, signoff, onGo, onTick, nameOf }: { steps: StepView[]; signoff: PathState['signoff']; onGo?: (t: Tool) => void; onTick?: (step: string, on: boolean) => void; nameOf: (id: string) => string }) {
  const phases = PHASES.filter(p => steps.some(x => x.step.phase === p));
  return <div className={s.path}>{phases.map(p => <Fragment key={p}>
    {p === 'Live' && <div className={`${s.gate} ${signoff ? s.open : ''}`}><b>{signoff ? `Signed off for live calls by ${nameOf(signoff.by)}, ${day(signoff.at)}` : 'George’s sign-off'}</b>{signoff ? signoff.note && <span>“{signoff.note}”</span> : <span>Comes before the first live call.</span>}</div>}
    <h4>{p === 'Live' ? 'Live calls' : p}</h4>
    <ol>{steps.filter(x => x.step.phase === p).map(x => <li key={x.step.id} className={x.done ? s.did : ''}>
      {onTick && !x.step.need ? <input type="checkbox" aria-label={x.step.title} checked={x.done} onChange={e => onTick(x.step.id, e.target.checked)} /> : <i aria-hidden="true">{x.done ? '✓' : ''}</i>}
      <div><b>{x.step.title}</b><span>{x.done && x.at ? `Done ${day(x.at)}${x.by && x.by !== 'practice' ? `, checked by ${nameOf(x.by)}` : ''}` : x.step.detail}</span></div>
      {x.step.need && !x.done && <em>{x.have} of {x.want}</em>}
      {onGo && x.step.need && !x.done && <button className="btn sm" onClick={() => onGo(x.step.need!.kind)}>Practice</button>}
    </li>)}</ol></Fragment>)}</div>;
}

const STATUS = { none: '', learning: 'On the path', ready: 'Ready for sign-off', signed: 'Signed off' } as const;
const SHOW: Kind[] = ['call', 'sprint', 'run', 'rules', 'eapp'];

export function TeamView({ me, agents, admin, nameOf, now }: { me: string; agents: string[]; admin: boolean; nameOf: (id: string) => string; now: number }) {
  const [team, setTeam] = useState<TeamEntry[] | null>(null), [set, setSet] = useState<TrainSettings | null>(null), [used, setUsed] = useState<{ n: number; usd: number } | undefined>();
  const [err, setErr] = useState(''), [open, setOpen] = useState<string | null>(null), [edit, setEdit] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const ids = agents.join();
  const load = useCallback(async () => { const r = await loadTeam(ids.split(',').filter(Boolean)); if (r.error !== undefined) setErr(r.error); else { setErr(''); setTeam(r.team); setSet(r.settings); setUsed(r.used); } }, [ids]);
  useEffect(() => { void load(); }, [load]);
  const act = async (agent: string, what: Parameters<typeof changePath>[2]) => {
    setBusy(true); const r = await changePath(agent, me, what); setBusy(false);
    if (r.error !== undefined) { setErr(r.error); return; }
    setErr(''); setNote(''); setTeam(t => t!.map(x => (x.row.agent === agent ? r : x)));
  };
  if (!team || !set) return err ? <p className="warnline" role="alert">{err} <button className="linkish" onClick={() => void load()}>Try again</button></p> : <div className="empty" role="status">Loading the team’s practice…</div>;
  const ready = team.filter(t => t.row.status === 'ready'), up = team.filter(t => (t.row.moving?.by ?? 0) > 0), quiet = team.filter(t => t.row.week === 0), names = (l: TeamEntry[]) => l.slice(0, l.length > 7 ? 5 : 7).map(t => nameOf(t.row.agent)).join(', ') + (l.length > 7 ? ` and ${l.length - 5} more` : '');
  const rows = [...team].sort((a, b) => Number(b.row.status === 'ready') - Number(a.row.status === 'ready') || b.row.week - a.row.week || nameOf(a.row.agent).localeCompare(nameOf(b.row.agent)));
  return <div className={s.team}>
    {err && <p className="warnline" role="alert">{err}</p>}
    <dl className={s.sum}>
      <div><dt>Practiced this week</dt><dd><b>{team.length - quiet.length}</b> of {team.length}</dd></div>
      <div><dt>Getting better</dt><dd>{up.length ? names(up) : 'Nobody yet. It takes six scores to tell.'}</dd></div>
      <div><dt>Ready for sign-off</dt><dd>{ready.length ? ready.map(t => <button key={t.row.agent} className={s.readyBtn} onClick={() => setOpen(t.row.agent)}>{nameOf(t.row.agent)}</button>) : 'Nobody right now'}</dd></div>
      <div><dt>No practice in 7 days</dt><dd>{quiet.length ? names(quiet) : 'Nobody'}</dd></div>
    </dl>
    <div className={s.tablewrap}><table className={s.grid}>
      <thead><tr><th scope="col">Agent</th><th scope="col">This week</th>{SHOW.map(k => <th key={k} scope="col">{{ call: 'Calls', sprint: 'Objections', run: 'Presentation', rules: 'Say this', eapp: 'eApp' }[k as 'call']}</th>)}<th scope="col">New agent path</th></tr></thead>
      <tbody>{rows.map(({ row: r, steps, startedAt, signoff, recent }) => { const on = open === r.agent; return <Fragment key={r.agent}>
        <tr className={on ? s.openRow : ''}><th scope="row"><button className={s.name} aria-expanded={on} onClick={() => { setOpen(on ? null : r.agent); setNote(''); }}>{nameOf(r.agent)}</button><small>{since(r.last, now)}</small></th>
          <td><b>{r.week}</b><small>{r.prevWeek} the week before</small></td>
          {SHOW.map(k => { const x = r.sums[k]; return <td key={k}>{x.avg == null ? <span className="muted">–</span> : <><b className={tone(x.avg)}>{x.avg.toFixed(1)}</b>{x.trend != null && Math.abs(x.trend) >= 0.5 && <small className={x.trend > 0 ? s.good : s.low}>{x.trend > 0 ? '▲' : '▼'} {Math.abs(x.trend)}</small>}</>}</td>; })}
          <td>{r.status === 'none' ? <span className="muted">–</span> : <span className={r.status === 'learning' ? '' : s.good}>{STATUS[r.status]}{r.status === 'learning' && <small>{r.before.done} of {r.before.of}</small>}</span>}</td></tr>
        {on && <tr className={s.detail}><td colSpan={8}><div>
          <section><h3>New agent path</h3>
            {startedAt == null ? <><p className="muted">Not on the path. Start it for someone new, and their practice counts from today.</p><button className="btn" disabled={busy} onClick={() => void act(r.agent, { do: 'start' })}>Start {nameOf(r.agent)}’s path</button></>
              : <><PathList steps={steps} signoff={signoff} nameOf={nameOf} onTick={busy ? undefined : (step, x) => void act(r.agent, { do: 'tick', step, on: x })} />
                {admin && (signoff ? <button className="linkish" disabled={busy} onClick={() => void act(r.agent, { do: 'undo' })}>Take back the sign-off</button>
                  : <form className={s.sign} onSubmit={e => { e.preventDefault(); void act(r.agent, { do: 'signoff', note }); }}>
                    {r.status !== 'ready' && <p className="muted">{r.before.of - r.before.done} {r.before.of - r.before.done === 1 ? 'step' : 'steps'} still open. You can sign off anyway.</p>}
                    <input aria-label="A note for them (optional)" placeholder="A note for them (optional)" value={note} onChange={e => setNote(e.target.value)} maxLength={400} /><button className={r.status === 'ready' ? 'btn go' : 'btn'} disabled={busy}>Sign off for live calls</button></form>)}</>}
          </section>
          <section><h3>Lately</h3>{recent.length ? <Recent logs={recent} now={now} /> : <p className="muted">No practice yet.</p>}</section>
        </div></td></tr>}
      </Fragment>; })}</tbody>
    </table></div>
    {admin && <div className={s.setbar}><button className="btn" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? 'Close settings' : 'Path steps, script and AI limits'}</button>{used && <span className="muted">AI practice today: {used.n} replies, about ${used.usd.toFixed(2)} of ${set.teamUsd}.</span>}</div>}
    {admin && edit && <Settings key={JSON.stringify(set)} was={set} onSaved={x => { setSet(x); setEdit(false); void load(); }} />}
  </div>;
}

export function Recent({ logs, now }: { logs: TeamEntry['recent']; now: number }) {
  return <ul className={s.recent}>{logs.map((l, i) => <li key={i}><b className={tone(l.score)}>{l.score ?? '✓'}</b><div><span>{KIND_LABEL[l.kind]}{l.label && l.label !== KIND_LABEL[l.kind] ? `: ${l.label}` : ''}</span>{l.fix && <small>Fix: {l.fix}</small>}</div><time>{since(l.at, now)}{l.secs >= 60 ? `, ${Math.round(l.secs / 60)} min` : ''}</time></li>)}</ul>;
}

function Settings({ was, onSaved }: { was: TrainSettings; onSaved: (s: TrainSettings) => void }) {
  const [steps, setSteps] = useState<PathStep[]>(was.steps), [lines, setLines] = useState(was.openers.join('\n\n')), [n, setN] = useState(String(was.agentDaily)), [usd, setUsd] = useState(String(was.teamUsd)), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const put = (i: number, x: Partial<PathStep>) => setSteps(a => a.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const move = (i: number, d: number) => setSteps(a => { const b = [...a], j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });
  const save = async () => {
    if (steps.some(x => !x.title.trim())) { setErr('Every step needs a name.'); return; }
    if (![n, usd].every(x => x.trim() && Number(x) >= 0)) { setErr('The limits need to be numbers.'); return; }
    setBusy(true); const r = await saveTrainSettings({ steps, openers: lines.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean), agentDaily: Number(n), teamUsd: Number(usd) }); setBusy(false);
    if (r.error !== undefined) setErr(r.error); else onSaved(r.settings);
  };
  return <section className={s.settings}>
    <h3>What a new agent does before live calls</h3>
    <p className="muted">These started as samples. Steps with a score check themselves off. The rest are yours to check.</p>
    <ol>{steps.map((x, i) => <li key={x.id}>
      <div className={s.stepRow}><select aria-label="When" value={x.phase} onChange={e => put(i, { phase: e.target.value as PathStep['phase'] })}>{PHASES.map(p => <option key={p}>{p}</option>)}</select>
        <input aria-label="Step" value={x.title} maxLength={90} onChange={e => put(i, { title: e.target.value })} />
        <button className="btn sm" aria-label={`Move ${x.title} up`} disabled={!i} onClick={() => move(i, -1)}>↑</button><button className="btn sm" aria-label={`Move ${x.title} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>↓</button><button className="btn sm" aria-label={`Remove ${x.title}`} onClick={() => setSteps(a => a.filter((_, j) => j !== i))}>Remove</button></div>
      <input aria-label={`Details for ${x.title}`} value={x.detail} maxLength={240} onChange={e => put(i, { detail: e.target.value })} />
      <div className={s.needRow}><select aria-label={`How ${x.title} gets checked off`} value={x.need?.kind ?? ''} onChange={e => put(i, { need: e.target.value ? { kind: e.target.value as Kind, count: x.need?.count ?? 1, score: e.target.value === 'warmup' ? 0 : x.need?.score || 7 } : undefined })}><option value="">A manager checks it off</option>{KINDS.map(k => <option key={k} value={k}>Practice: {KIND_LABEL[k]}</option>)}</select>
        {x.need && <><label>times <input type="number" min={1} max={50} value={x.need.count} onChange={e => put(i, { need: { ...x.need!, count: Number(e.target.value) || 1 } })} /></label>{x.need.kind !== 'warmup' && <label>score at least <input type="number" min={0} max={10} step={0.5} value={x.need.score} onChange={e => put(i, { need: { ...x.need!, score: Number(e.target.value) } })} /></label>}</>}</div>
    </li>)}</ol>
    <button className="btn" onClick={() => setSteps(a => [...a, { id: `s${Date.now().toString(36)}`, phase: 'First week', title: '', detail: '' }])}>Add a step</button>
    <h3>Phone script for the warm-up</h3>
    <p className="muted">Put a blank line between scripts and they take turns by day. Leave it empty to use the best opener from your team’s real calls.</p>
    <textarea aria-label="Phone scripts" rows={6} value={lines} onChange={e => setLines(e.target.value)} placeholder="Hi, this is ___ …" />
    <h3>AI limits</h3>
    <div className={s.needRow}><label>Replies per agent a day <input type="number" min={0} max={1000} value={n} onChange={e => setN(e.target.value)} /></label><label>Whole team, dollars a day <input type="number" min={0} max={200} step={0.5} value={usd} onChange={e => setUsd(e.target.value)} /></label></div>
    {err && <p className="warnline" role="alert">{err}</p>}
    <div className={s.acts}><button className="btn primary" disabled={busy} onClick={() => void save()}>Save</button></div>
  </section>;
}
