'use client';
import type { Drill } from './trainingParts';
import {Assignment} from './assignment';
// Coaching > My Coach (George, 2026-12-02 overhaul): the page an agent opens every day. Ask anything about a contact or
// call; the brief for the next appointment; one thing to work on this week (from their presentations); this week's
// numbers; the latest presentation as game film; the team's best answers; progress over time; the coach's weekly note.
import { useEffect, useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { scoreSums, type PresRow } from '../../src/meet/present';
import { demoPresentations } from '../../src/meet/presDemo';
import { demoPlaybook, DEMO_WEEKLY } from '../../src/quo/coachDemo';
import { rebuttalsFor, type Playbook } from '../../src/quo/playbook';
import { tagKind } from '../../src/rules/tags';
import { LIVE } from '../../src/live/supabase';
import { loadPlaybook, loadPresentations, loadWeekly, type WeeklyNote } from '../../src/live/coachClient';
import { useAiBrief } from '../../src/live/useAiBrief';
import { factsByTopic, lastCallNotes } from '../../src/brief/profile';
import { TranscriptSearch } from './transcriptSearch';
import { TZ } from './shared';
import { PaceWeek } from './pace';
import { STAGE_PRACTICE } from '../../src/coach/library';

const DAY = 86_400_000, WEEK = 7 * DAY;
const tm = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' });
const md = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const hourET = (t: number) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }).format(t)) % 24;
type Row = PresRow & { agentId: string };

export function CoachHome({ me, who, agents, contacts, now, onFilm, onTab, onSpotter, onPractice }: {
  me: AgentSetting; who: string; agents: AgentSetting[]; contacts: Contact[]; now: number; onFilm: (id: string) => void; onTab: (t: 'chat' | 'library' | 'numbers') => void; onSpotter?: (q: string) => void;
  /** opens the matching drill in Training; only on your own page */ onPractice?: (d: Drill) => void;
}) {
  const agentId = who === 'all' ? me.id : who;
  const agent = agents.find(a => a.id === agentId) ?? me;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [pb, setPb] = useState<Playbook | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [weekly, setWeekly] = useState<WeeklyNote | null>(null);
  useEffect(() => {
    let alive = true;
    if (!LIVE) { setRows(demoPresentations(agentId, now)); setPb(demoPlaybook(now)); setWeekly({ at: now, text: DEMO_WEEKLY, calls: 12 }); return; }
    setRows(null); setWeekly(null); setLoadError(false); setSelected('');
    loadPresentations(agentId, now - 8 * WEEK).then(r => { if (alive) setRows(r); }).catch(() => { if (alive) setLoadError(true); });
    loadPlaybook().then(p => { if (alive) setPb(p); }).catch(() => {});
    loadWeekly(agentId).then(w => { if (alive) setWeekly(w); }).catch(() => {});
    return () => { alive = false; };
  }, [agentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const week = (rows ?? []).filter(r => r.at >= now - WEEK);
  const month = (rows ?? []).filter(r => r.at >= now - 30 * DAY);
  const sm = useMemo(() => scoreSums(month.map(r => r.tags!).filter(Boolean)), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const focus = sm.weakest.find(x => x.covered >= 3 && x.avg != null && x.avg < 4);
  const focusHits = focus ? week.filter(r => (r.tags?.stages?.find(s => s.stage === focus.stage)?.score ?? 0) >= 4).length : 0;
  const sold = week.filter(r => r.tags?.presOutcome === 'Sold').length;
  const talk = week.map(r => r.tags?.talkShare).filter((n): n is number => n != null);
  const latest = rows?.[0];
  // the next appointment (only for the agent's own contacts, which this screen has)
  const next = agentId === me.id ? contacts.filter(c => c.callAt != null && c.callAt > now - 30 * 60_000 && tagKind(c.tag) === 'scheduled').sort((a, b) => a.callAt! - b.callAt!)[0] : undefined;
  // progress: average score per week, last 8 weeks
  const weeks = useMemo(() => Array.from({ length: 8 }, (_, i) => {
    const to = now - (7 - i) * WEEK, from = to - WEEK;
    const s = (rows ?? []).filter(r => r.at >= from && r.at < to && r.tags?.score).map(r => r.tags!.score!);
    return { label: md.format(to - DAY).replace(/^\w+, /, ''), avg: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null, n: s.length };
  }), [rows, now]);
  const best = (pb?.objections ?? []).slice(0, 3).map(o => ({ label: o.label, r: pb ? rebuttalsFor(pb, o.label).find(x => x.tried ? x.saved > 0 : true) : undefined })).filter(x => x.r);
  const example = focus && month.find(r => r.tags?.stages?.some(x => x.stage === focus.stage && x.covered && x.score < 4));
  const evidence = example?.tags?.stages?.find(x => x.stage === focus?.stage);
  const [search,setSearch] = useState(false);
  const [selected,setSelected] = useState('');
  const stage = latest?.tags?.stages?.find(x => x.stage === selected);
  if (loadError) return <p className="warnline coachdemo">The presentation report did not load. Refresh to try again.</p>;
  return <div className="ch coachDesk">
    {agentId===me.id&&<Assignment key={agentId} agent={agentId} now={now} rows={rows??[]}/> }
    <div className="chrow coachTop">
      <span>{agent.name} · {rows ? rows.length + ' Meet presentations in 8 weeks' : 'Loading presentations…'}</span>
      <button className="btn sm" aria-expanded={search} onClick={() => setSearch(!search)}>{search ? 'Close search' : 'Search transcripts'}</button>
    </div>
    <div hidden={!search}><TranscriptSearch me={me} who={agentId} agents={agents} contacts={contacts} onSpotter={onSpotter} /></div>
    <div className="deskGrid">
      <section className="chcard training">
        <div className="chrow"><div className="cheye">Practice this week</div>
          {focus && <span className="rating">{focus.avg!.toFixed(1)} / 5 avg</span>}</div>
        {focus ? <>
          <h2>{focus.stage}</h2>
          {evidence?.note && <p>{evidence.note}</p>}
          <div className="coachExample"><b>Practice line · sample wording</b> &ldquo;{STAGE_PRACTICE[focus.stage]}&rdquo;</div>
          <div className="chrow"><span className="sourceLabel">AI score · {focus.covered} {focus.covered === 1 ? 'presentation' : 'presentations'} · last 30 days</span>
            <span className="sourceLabel">{focusHits} scored 4+ this week · goal 3</span></div>
          <div className="chbar"><i style={{ width: Math.min(100, focusHits / 3 * 100) + '%' }} /></div>
          <div className="deskButtons">
            {onPractice && <button className="btn primary" onClick={() => onPractice({ tool: 'run', stage: focus.stage })}>Practice this in Training</button>}
            {example && <button className={onPractice ? 'btn' : 'btn primary'} onClick={() => onFilm(example.id)}>Review film · {md.format(example.at)}</button>}
            <button className="btn" onClick={() => onTab('chat')}>Open Coach chat</button>
          </div>
        </> : <p>{rows ? 'Once enough stages are scored, a practice suggestion will appear here.' : 'Loading your scorecards…'}</p>}
      </section>
      <aside className="chcard pulse">
        <div className="chrow"><div className="cheye">Last 7 days</div><button className="linkish" onClick={() => onTab('numbers')}>All numbers →</button></div>
        <div className="chstats">
          <div><b>{rows ? week.length : '—'}</b><span>Presentations</span></div>
          <div><b className="c-sold">{rows ? sold : '—'}</b><span>Sold</span></div>
          <div><b>{talk.length ? Math.round(100 - talk.reduce((a,b) => a+b,0) / talk.length) + '%' : '—'}</b><span>Client talk time</span></div>
          <div><b>{rows ? week.reduce((a,r) => a + (r.tags?.referrals ?? 0),0) : '—'}</b><span>Referrals</span></div>
        </div>
        {agentId === me.id && <NextUp c={next} agent={agent.name} now={now} />}
      </aside>
    </div>
    {latest && <section className="chcard">
      <div className="chrow"><div><div className="cheye">Latest presentation · {md.format(latest.at)}</div>
        <h3>{latest.title.replace(/^Presentation:\s*/i, '') || 'Presentation'} · {latest.tags?.presOutcome}</h3></div>
        <button className="btn sm" onClick={() => onFilm(latest.id)}>Open Game Film</button></div>
      {latest.tags?.stages && <div className="deskStages">{latest.tags.stages.map(x => <button key={x.stage}
        aria-pressed={stage === x} onClick={() => setSelected(stage === x ? '' : x.stage)}>
        <i className={!x.covered ? '' : x.score >= 4 ? 'high' : x.score >= 3 ? 'mid' : 'low'} />
        <span>{x.stage}</span><b>{x.covered ? x.score + '/5' : '—'}</b></button>)}</div>}
      {stage && <p className="chans"><b>{stage.stage}</b>{stage.note || (stage.covered ? 'No extra notes.' : 'Stage skipped.')}</p>}
      {(latest.tags?.wentWell || latest.tags?.tryNext) && <p className="muted">{latest.tags?.wentWell && <><b className="c-sold">Went well:</b> {latest.tags.wentWell} </>}{latest.tags?.tryNext && <><b className="c-pres">Try next:</b> {latest.tags.tryNext}</>}</p>}
    </section>}
    <PaceWeek who={agentId} now={now} meId={me.id} />
    <div className="chgrid2">
      <section className="chcard">
        <div className="chrow"><h3>Team Playbook</h3><button className="linkish" onClick={() => onTab('library')}>Open the library</button></div>
        {best.length ? best.map(b => <div key={b.label} className="chans"><b>{b.label}</b><span>&ldquo;{b.r!.line}&rdquo;</span>
          <small className="muted">{b.r!.tried ? `Conversation continued in ${b.r!.saved} of ${b.r!.tried} attempts` : b.r!.from === 'george' ? 'From George' : 'Idea'}</small></div>)
          : <p className="muted">The Team Playbook fills this in as calls come in.</p>}
      </section>
      <ScoreWeeks weeks={weeks} />
    </div>
    {weekly && <section className="chcard"><div className="chrow"><h3>Your coach&rsquo;s note this week</h3><button className="linkish" onClick={() => onTab('chat')}>Ask the coach about it</button></div><p className="coachnote">{weekly.text}</p></section>}
    <button className="linkish chall" onClick={() => onTab('numbers')}>See all the numbers (calls, presentations, slide by slide, Monday notes)</button>
  </div>;
}

/** Claude's overall presentation score (1-10) per week, last 8 weeks, with a scale and a 4-week summary (polish 2026-12-24). */
function ScoreWeeks({ weeks }: { weeks: { label: string; avg: number | null; n: number }[] }) {
  const avgOf = (w: typeof weeks) => { const n = w.reduce((a, x) => a + x.n, 0); return n ? { avg: w.reduce((a, x) => a + (x.avg ?? 0) * x.n, 0) / n, n } : null; };
  const recent = avgOf(weeks.slice(4)), before = avgOf(weeks.slice(0, 4));
  const diff = recent && before ? recent.avg - before.avg : null;
  const any = weeks.some(w => w.avg != null);
  return <section className="chcard scoreweeks">
    <div className="chrow"><h3>Your presentation score, week by week</h3><span className="sourceLabel">Claude&rsquo;s overall score, out of 10</span></div>
    {any ? <>
      <div className="swplot" role="img" aria-label={`Weekly presentation scores: ${weeks.map(w => `week ending ${w.label} ${w.avg != null ? w.avg.toFixed(1) : 'none'}`).join(', ')}`}>
        <div className="swaxis" aria-hidden><span>10</span><span>5</span><span>0</span></div>
        <div className="swbars">{weeks.map((w, i) => <div key={i} className="swwk" title={w.avg != null ? `Week ending ${w.label}: ${w.avg.toFixed(1)} / 10 over ${w.n} presentation${w.n === 1 ? '' : 's'}` : `Week ending ${w.label}: no scored presentations`}>
          {w.avg != null ? <><span className="swn">{w.avg.toFixed(1)}</span><i style={{ height: `${Math.max(3, w.avg * 10)}%` }} /></> : <span className="swnone">&ndash;</span>}
        </div>)}</div>
      </div>
      <div className="swlabels" aria-hidden><span /><div>{weeks.map((w, i) => <small key={i}>{w.label}</small>)}</div></div>
      <p className="muted swsum">{recent ? <>Last 4 weeks: <b>{recent.avg.toFixed(1)}</b> over {recent.n} presentation{recent.n === 1 ? '' : 's'}{diff != null && Math.abs(diff) >= 0.1 ? <>, <b className={diff > 0 ? 'c-sold' : 'c-noshow'}>{diff > 0 ? 'up' : 'down'} {Math.abs(diff).toFixed(1)}</b> from the 4 weeks before</> : diff != null ? ', about the same as the 4 weeks before' : ''}.</> : 'No scored presentations in the last 4 weeks.'}</p>
    </> : <p className="muted">Scores show here once Claude has read a presentation. Each week gets one bar.</p>}
  </section>;
}

function NextUp({ c, agent, now }: { c?: Contact; agent: string; now: number }) {
  const ai = useAiBrief(c, c ? 'appt' : null, agent, now, TZ);
  if (!c) return <section className="chcard"><div className="cheye c-amber">Next up</div><p className="muted">No appointments coming up. Book one from Today and its brief shows here.</p></section>;
  const last = lastCallNotes(c.notes), known = factsByTopic(c.profile, now);
  return <section className="chcard">
    <div className="cheye c-amber">Next up · {tm.format(c.callAt!)}</div>
    <h3>{c.first} {c.last}{c.city || c.state ? <span className="muted">, {[c.city, c.state].filter(Boolean).join(' ')}</span> : null}</h3>
    {ai.b ? <><p>{ai.b.who}</p><p><b>Open with:</b> {ai.b.openWith}</p></> : ai.busy ? <p className="muted">Claude is writing the brief…</p> : null}
    {!ai.b && last && <p className="muted"><b>Last call:</b> {last.text}</p>}
    {known.length > 0 && <p className="muted">{known.slice(0, 3).map(g => `${g.topic}: ${g.items.map(f => f.fact).join(', ')}`).join(' · ')}</p>}
  </section>;
}
