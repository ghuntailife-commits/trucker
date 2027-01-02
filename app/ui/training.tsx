'use client';
// Training (George, 2027-01-01): practice before the real thing. Coaching reads real calls and presentations; this is
// where a weak part gets worked on. Everything stays loaded while it is hidden, so a half-done eApp or run-through is
// still there after a visit to another page, and anything out loud stops the moment the page is left or a real call starts.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AgentSetting, Role } from '../../src/team/agents';
import { etDate, pathView, sumKind, warmedUpToday, warmupStreak, type Kind, type TrainRecord, type TrainSettings } from '../../src/training/record';
import { losses, type Loss } from '../../src/training/sprint';
import { warmupFor } from '../../src/training/warmup';
import { moodOf, typeOf } from '../../src/training/calls';
import type { Playbook } from '../../src/quo/playbook';
import { loadHeard, loadOpeners, loadTraining } from '../../src/live/trainingClient';
import { CallPractice } from './trainingCall';
import { RunThrough, Rules, Sprint } from './trainingDrills';
import { EappExercise, SimFrame, useSim } from './trainingEapp';
import { PathList, Recent, TeamView } from './trainingTeam';
import { WarmUp } from './trainingWarmup';
import { tone, type Drill, type Tool } from './trainingParts';
import s from './training.module.css';

export type { Drill } from './trainingParts';
const TOOLS: { id: Exclude<Tool, 'warmup'>; title: string; what: string; time: string }[] = [
  { id: 'call', title: 'Phone roleplay', what: 'Talk out loud with a trucker who’s busy, skeptical or already covered.', time: '3 to 5 min' },
  { id: 'sprint', title: 'Objection sprint', what: '60 seconds of objections, starting with the ones you lose on.', time: '2 min' },
  { id: 'run', title: 'Presentation run-through', what: 'All 12 parts out loud, Opening to DocuSign, on a timer.', time: '4 or 20 min' },
  { id: 'eapp', title: 'Live eApp', what: 'Size up a family, build three plans, and write it.', time: '10 to 20 min' },
  { id: 'rules', title: 'Say this, not that', what: 'Replacing coverage, health answers, and what you can’t promise.', time: '3 min' },
];

interface Props {
  on: boolean; me: AgentSetting; selfId: string; role: Role; agents: AgentSetting[]; /** a real call is going on this screen */ inCall: boolean; now: number;
  /** the people this person looks after; empty = no team view */ team: string[]; drill?: Drill | null; onDrill?: () => void;
}
/** Loads the first time it is opened, then stays loaded. */
export function TrainingPage(p: Props) {
  const [opened, setOpened] = useState(p.on);
  useEffect(() => { if (p.on) setOpened(true); }, [p.on]);
  return opened ? <div hidden={!p.on}><Training {...p} /></div> : null;
}

function Training({ on, me, selfId, role, agents, inCall, now, team, drill, onDrill }: Props) {
  const [tab, setTab] = useState<'practice' | 'eapp' | 'team'>(role === 'manager' && me.id === selfId ? 'team' : 'practice'), [bar, setBar] = useState<ReactNode | null>(null), sim = useSim();
  const nameOf = useCallback((id: string) => agents.find(a => a.id === id)?.name ?? (id === 'george' ? 'George' : id), [agents]);
  const showTeam = team.length > 0 && me.id === selfId, mine = me.id === selfId;
  useEffect(() => { if (drill) setTab('practice'); }, [drill]);
  const shown = tab === 'team' && !showTeam ? 'practice' : tab, writing = shown === 'practice' && bar !== null;
  return <div className={`respage ${s.page}`}>
    <section className="hero"><div><h1>Training</h1><div className={s.sub}>{mine ? 'Practice here, then dial. Nothing on this page calls a real client.' : `${me.name}’s practice. Anything you try here isn’t saved for ${me.name}.`}</div></div>
      <div className="seg coachtabs" role="tablist" aria-label="Training">
        {([['practice', 'Practice'], ['eapp', 'eApp'], ...(showTeam ? [['team', 'Team']] : [])] as ['practice' | 'eapp' | 'team', string][]).map(([id, l]) => <button key={id} role="tab" aria-selected={shown === id} className={shown === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}
      </div></section>
    <div className={s.body}>
      {/* a call made on the phone app only ends here when its result is marked, so say that */}
      {inCall && shown === 'practice' && <p className={`warnline ${s.held}`} role="status">Talking is on hold while you’re on a real call. Already hung up? Mark how it went on Today, and practice opens back up.</p>}
      <div hidden={shown !== 'practice' || writing}><Practice key={me.id} agent={me.id} mine={mine} live={on && shown === 'practice' && !inCall} now={now} sim={sim} onWrite={setBar} drill={drill} onDrill={onDrill} nameOf={nameOf} /></div>
      <SimFrame sim={sim} show={shown === 'eapp' || writing} bar={writing ? bar : undefined} />
      {shown === 'team' && on && <TeamView me={selfId} agents={team} admin={role === 'admin'} nameOf={nameOf} now={now} />}
    </div>
  </div>;
}

function Practice({ agent, mine, live, now, sim, onWrite, drill, onDrill, nameOf }: { agent: string; mine: boolean; live: boolean; now: number; sim: ReturnType<typeof useSim>; onWrite: (b: ReactNode | null) => void; drill?: Drill | null; onDrill?: () => void; nameOf: (id: string) => string }) {
  const [rec, setRec] = useState<TrainRecord | null>(null), [set, setSet] = useState<TrainSettings | null>(null), [err, setErr] = useState('');
  const [lost, setLost] = useState<Loss[] | null>(null), [book, setBook] = useState<Playbook | null>(null);
  const [tool, setTool] = useState<Drill | null>(null);
  const load = useCallback(async () => { const r = await loadTraining(agent); if (r.error !== undefined) setErr(r.error); else { setErr(''); setRec(r.record); setSet(r.settings); } }, [agent]);
  useEffect(() => { void load(); void loadHeard(agent).then(h => setLost(losses(h)), () => setLost([])); void loadOpeners().then(setBook); }, [agent, load]);
  useEffect(() => { if (drill) { setTool(drill); onDrill?.(); } }, [drill, onDrill]);
  const saved = useCallback(() => { void load(); }, [load]);
  const today = etDate(now), w = useMemo(() => (set && lost ? warmupFor(today, agent, set.openers, book, lost) : null), [today, agent, set, book, lost]);
  const back = () => setTool(null), logs = rec?.logs ?? [], common = { agent, live, onBack: back, onSaved: saved };

  if (tool) return tool.tool === 'call' ? <CallPractice {...common} /> : tool.tool === 'sprint' ? <Sprint {...common} lost={lost} /> : tool.tool === 'run' ? <RunThrough key={tool.stage ?? ''} {...common} stage={tool.stage} />
    : tool.tool === 'rules' ? <Rules {...common} mine={mine} /> : tool.tool === 'eapp' ? <EappExercise agent={agent} mine={mine} logs={logs} sim={sim} onWrite={onWrite} onBack={back} onSaved={saved} />
      : w ? <WarmUp agent={agent} mine={mine} live={live} w={w} onBack={back} onSaved={saved} onDone={back} /> : <div className="empty" role="status">Getting your warm-up ready…</div>;

  if (!rec || !set) return err ? <p className="warnline" role="alert">{err} <button className="linkish" onClick={saved}>Try again</button></p> : <div className="empty" role="status">Loading your practice…</div>;
  const done = warmedUpToday(logs, now), streak = warmupStreak(logs, now), path = rec.path ? pathView(rec, set.steps) : null;
  return <div className={s.home}>
    {err && <p className="warnline" role="alert">{err}</p>}
    <div className={path && !path.finished ? s.lead : s.stack}><div className={s.stack}>
      <section className={s.warm} aria-label="Today’s warm-up">
        <div><h2>{done ? 'Warmed up. Go dial.' : 'Ten minutes before you dial'}</h2>
          <p>{streak > 0 ? `${streak} ${streak === 1 ? 'working day' : 'working days'} in a row.` : 'One script, one objection, one call.'}</p></div>
        <ol>{[['Script', w ? w.opener.line : '…'], ['Objection', w ? `“${w.card.says}”` : '…'], ['Call', w ? `${typeOf(w.typeId)!.label}, ${moodOf(w.moodId)!.label.toLowerCase()}` : '…']].map(([k, v]) => <li key={k}><b>{k}</b><span>{v}</span></li>)}</ol>
        <button className={done ? s.ghost : s.start} disabled={!w} onClick={() => setTool({ tool: 'warmup' })}>{done ? 'Do it again' : 'Start the warm-up'}</button>
      </section>
      <ul className={s.tools}>{TOOLS.map(t => { const x = sumKind(logs, t.id as Kind); return <li key={t.id}><button onClick={() => setTool({ tool: t.id })}>
        <b>{t.title}</b><span>{t.what}</span>
        <small><span>{t.time}</span>{x.avg != null && <span>averaging <em className={tone(x.avg)}>{x.avg.toFixed(1)}</em>{x.trend != null && Math.abs(x.trend) >= 0.5 && <em className={x.trend > 0 ? s.good : s.low}> {x.trend > 0 ? '▲' : '▼'} {Math.abs(x.trend)}</em>}</span>}</small></button></li>; })}</ul>
      {logs.length > 0 && <section className={s.lately}><h2>Lately</h2><Recent logs={[...logs].reverse().slice(0, 6)} now={now} /></section>}
    </div>
      {path && !path.finished && <section className={s.pathcard}>
        <h2>{path.signed ? 'You’re live' : path.ready ? 'Ready for sign-off' : 'Your path to live calls'}</h2>
        {!path.signed && <div className={s.prog}><i aria-hidden="true"><em style={{ width: `${(path.before.done / Math.max(1, path.before.of)) * 100}%` }} /></i><span>{path.before.done} of {path.before.of}</span></div>}
        <PathList steps={path.steps} signoff={rec.path!.signoff} nameOf={nameOf} onGo={t => setTool({ tool: t })} />
      </section>}
    </div>
  </div>;
}

/** The team's practice on its own, for a manager with no lists of their own. */
export function TrainingTeamPage({ me, agents, now }: { me: string; agents: AgentSetting[]; now: number }) {
  return <div className={`respage ${s.page}`}><section className="hero"><div><h1>Training</h1><div className={s.sub}>Who practiced, who is getting better, and who is ready for live calls.</div></div></section>
    <div className={s.body}><TeamView me={me} agents={agents.filter(a => a.active && a.role !== 'admin').map(a => a.id)} admin={false} nameOf={id => agents.find(a => a.id === id)?.name ?? id} now={now} /></div></div>;
}
