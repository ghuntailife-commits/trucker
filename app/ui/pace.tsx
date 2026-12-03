'use client';
// Talking speed (George, 2026-12-03): words per minute from the Meet transcripts, shown on Game film (one
// presentation, part by part), My Coach (this week, flagged when too fast) and Numbers (per part, per agent).
// The sweet spot and the research behind it are in src/coach/pace.ts and Library > What top sellers do.
import { useEffect, useMemo, useState } from 'react';
import { PACE, paceZone, ZONE_LABEL, ZONE_TONE, avgPace, type Pace } from '../../src/coach/pace';
import { PRES_STAGES } from '../../src/meet/present';
import { LIVE } from '../../src/live/supabase';
import { loadPace, type PaceRow } from '../../src/live/coachClient';
import { demoPresentations } from '../../src/meet/presDemo';
import { DEMO_PACE } from '../../src/coach/filmDemo';
import { clockTxt } from '../../src/coach/film';
import { Panel } from './charts';

type P = PaceRow['pace'];
const LO = 100, HI = 220;
const pos = (w: number) => `${Math.max(0, Math.min(100, ((w - LO) / (HI - LO)) * 100))}%`;

/** A track from 100 to 220 wpm with the sweet spot shaded and a mark at the pace. */
export function PaceGauge({ wpm, client }: { wpm: number; client?: number | null }) {
  return <div className="pgauge" role="img" aria-label={`${wpm} words a minute; the sweet spot is ${PACE.low} to ${PACE.high}`}>
    <div className="pgtrack"><i className="pgband" style={{ left: pos(PACE.low), width: `calc(${pos(PACE.high)} - ${pos(PACE.low)})` }} />
      {client ? <b className="pgmark client" style={{ left: pos(client) }} title={`Client ${client} wpm`} /> : null}
      <b className={`pgmark z-${paceZone(wpm)}`} style={{ left: pos(wpm) }} title={`You ${wpm} wpm`} /></div>
    <div className="pgends"><span>{LO}</span><span>sweet spot {PACE.low}–{PACE.high}{client ? <> · <i className="pgkey" /> client</> : null}</span><span>{HI}</span></div>
  </div>;
}

const Zone = ({ wpm }: { wpm: number }) => <span className={`spill mini ${ZONE_TONE[paceZone(wpm)]}`}>{ZONE_LABEL[paceZone(wpm)]}</span>;

/** Pace in each part of the deck, as bars against the sweet spot. */
function StageBars({ stages }: { stages: { stage: string; wpm: number; minutes?: number; n?: number }[] }) {
  if (!stages.length) return <p className="hint">Pace by part shows once the game film has marked the parts of this presentation.</p>;
  return <div className="pstages">{stages.map(s => <div key={s.stage} className="pstage" title={`${s.stage}: ${s.wpm} wpm${s.minutes ? ` over about ${s.minutes} min` : ''}${s.n ? ` · ${s.n} presentation${s.n === 1 ? '' : 's'}` : ''}`}>
    <span className="pstn">{s.stage}</span>
    <div className="pgtrack sm"><i className="pgband" style={{ left: pos(PACE.low), width: `calc(${pos(PACE.high)} - ${pos(PACE.low)})` }} /><b className={`pgmark z-${paceZone(s.wpm)}`} style={{ left: pos(s.wpm) }} /></div>
    <span className={`pstv z-${paceZone(s.wpm)}`}>{s.wpm}</span></div>)}</div>;
}

function advice(p: { agentWpm: number | null; questions: number; longestRunSec: number }, stages: { stage: string; wpm: number }[] = []): string {
  const out: string[] = [];
  const fast = [...stages].filter(s => s.wpm > PACE.high).sort((a, b) => b.wpm - a.wpm)[0];
  if (p.agentWpm && p.agentWpm > PACE.fast) out.push('You were talking fast. Top sellers are a little slower than everyone else, and buyers trust a calm pace.');
  else if (p.agentWpm && p.agentWpm > PACE.high) out.push('A touch quick overall.');
  else if (p.agentWpm && p.agentWpm < PACE.low) out.push('Nice and calm. Keep the energy up so it doesn’t drag.');
  else if (p.agentWpm) out.push('Good pace overall.');
  if (fast) out.push(`Slow down most in ${fast.stage} (${fast.wpm} wpm)${/plan|term|price/i.test(fast.stage) ? ', where the price and the big ideas need to land' : ''}.`);
  if (p.questions < 8) out.push(`Only ${p.questions} questions from you. Calls that close usually have about 11 to 16, spread through the call.`);
  if (p.longestRunSec > 150) out.push(`Your longest stretch without the client talking was about ${clockTxt(p.longestRunSec)}. Check in with a question every minute or so.`);
  return out.join(' ');
}

/** Game film: one presentation. */
export function PaceView({ pace }: { pace: P }) {
  if (!pace.agentWpm) return <section className="pacecard"><h3>Talking speed</h3><p className="hint">Not enough of the transcript was timed to measure your pace on this one.</p></section>;
  return <section className="pacecard" aria-label="Talking speed">
    <div className="chrow"><h3>Talking speed</h3><Zone wpm={pace.agentWpm} /></div>
    <div className="pacekpis">
      <div><b>{pace.agentWpm}</b><span>your words a minute</span></div>
      {pace.clientWpm ? <div><b>{pace.clientWpm}</b><span>client&rsquo;s pace</span></div> : null}
      <div><b>{pace.questions}</b><span>questions you asked</span></div>
      <div><b>{clockTxt(pace.longestRunSec)}</b><span>longest stretch talking</span></div>
    </div>
    <PaceGauge wpm={pace.agentWpm} client={pace.clientWpm} />
    <div className="eyebrow">Pace in each part</div>
    <StageBars stages={pace.stages ?? []} />
    <p className="pacetip">{advice(pace, pace.stages)}</p>
    <p className="hint">Measured from the Meet transcript&rsquo;s time stamps, so it&rsquo;s close, not exact. Sweet spot {PACE.low}–{PACE.high}; over {PACE.fast} is too fast.</p>
  </section>;
}

/** Talking speed rows for an agent (or 'all'), from the server or the demo. */
export function usePace(who: string, days: number, now: number, meId: string): { rows: PaceRow[] | null; missing: number; err: string } {
  const [rows, setRows] = useState<PaceRow[] | null>(null);
  const [missing, setMissing] = useState(0);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    if (!LIVE) {
      setRows(demoPresentations(meId, now).filter(r => r.at >= now - days * 86_400_000).flatMap(r => DEMO_PACE[r.id] ? [{ id: r.id, agentId: r.agentId, at: r.at, pace: DEMO_PACE[r.id] }] : []));
      return;
    }
    setRows(null); setErr('');
    loadPace(who, days).then(r => { if (!alive) return; if (r.error) { setErr(r.error); setRows([]); } else { setRows(r.rows ?? []); setMissing(r.missing ?? 0); } });
    return () => { alive = false; };
  }, [who, days]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, missing, err };
}

function stageAvg(list: P[]): { stage: string; wpm: number; n: number }[] {
  return PRES_STAGES.flatMap(st => {
    let w = 0, m = 0, n = 0;
    for (const p of list) { const s = p.stages?.find(x => x.stage === st); if (!s) continue; w += s.wpm * Math.max(1, s.minutes); m += Math.max(1, s.minutes); n++; }
    return m ? [{ stage: st, wpm: Math.round(w / m), n }] : [];
  });
}

/** My Coach: this week's pace, flagged when too fast. */
export function PaceWeek({ who, now, meId }: { who: string; now: number; meId: string }) {
  const { rows } = usePace(who, 30, now, meId);
  const week = useMemo(() => (rows ?? []).filter(r => r.at >= now - 7 * 86_400_000), [rows, now]);
  const use = week.length ? week : (rows ?? []);
  const a = avgPace(use.map(r => r.pace));
  const st = stageAvg(use.map(r => r.pace));
  const longest = Math.max(0, ...use.map(r => r.pace.longestRunSec));
  return <section className="chcard">
    <div className="chrow"><div className="cheye c-blue">Your talking speed {week.length ? 'this week' : rows?.length ? 'last 30 days' : ''}</div>{a.wpm ? <Zone wpm={a.wpm} /> : null}</div>
    {rows === null ? <p className="muted">Loading…</p> : !a.wpm ? <p className="muted">Shows once a presentation with a Meet transcript comes in.</p> : <>
      <div className="chstats c4">
        <div><b className={a.wpm > PACE.high ? 'c-pres' : ''}>{a.wpm}</b><span>words a minute</span></div>
        <div><b>{a.questions ?? '—'}</b><span>questions per presentation</span></div>
        <div><b>{clockTxt(longest)}</b><span>longest stretch</span></div>
        <div><b>{a.n}</b><span>presentation{a.n === 1 ? '' : 's'}</span></div>
      </div>
      <PaceGauge wpm={a.wpm} />
      {a.wpm > PACE.high && <p className="warnline">⚠ Faster than the {PACE.low}–{PACE.high} sweet spot.{st.length ? ` Fastest in ${[...st].sort((x, y) => y.wpm - x.wpm)[0].stage}.` : ''} Pause after the price and after each big point.</p>}
    </>}
  </section>;
}

/** Numbers > Presentations: pace per part and per agent. */
export function PacePanel({ who, days, now, meId, name }: { who: string; days: number; now: number; meId: string; name: (id: string) => string }) {
  const { rows, missing, err } = usePace(who, days, now, meId);
  if (rows === null) return <Panel span={4} title="Talking speed"><p className="hint pad16">Measuring talking speed…</p></Panel>;
  const a = avgPace(rows.map(r => r.pace));
  const client = avgPace(rows.map(r => r.pace.clientWpm ? { ...r.pace, agentWpm: r.pace.clientWpm } : null));
  const st = stageAvg(rows.map(r => r.pace));
  const agents = [...new Set(rows.map(r => r.agentId))].map(id => {
    const mine = rows.filter(r => r.agentId === id).map(r => r.pace);
    const s = stageAvg(mine).sort((x, y) => y.wpm - x.wpm)[0];
    return { id, ...avgPace(mine), fastest: s, longest: Math.max(0, ...mine.map(p => p.longestRunSec)) };
  }).sort((x, y) => (y.wpm ?? 0) - (x.wpm ?? 0));
  return <Panel span={4} title="Talking speed" meta={`Words a minute from Meet transcripts · sweet spot ${PACE.low}–${PACE.high}`}>
    {err && <p className="warnline pad16">{err}</p>}
    {!a.wpm ? <p className="hint pad16">No timed transcripts in this range yet.</p> : <div className="pacepanel">
      <div className="pacekpis">
        <div><b>{a.wpm}</b><span>{who === 'all' ? 'team' : 'your'} pace</span></div>
        {client.wpm ? <div><b>{client.wpm}</b><span>clients&rsquo; pace</span></div> : null}
        <div><b>{a.questions ?? '—'}</b><span>questions per presentation</span></div>
        <div><b>{a.n}</b><span>presentations timed</span></div>
        <Zone wpm={a.wpm} />
      </div>
      <PaceGauge wpm={a.wpm} client={client.wpm} />
      <div className="eyebrow">Pace in each part</div>
      <StageBars stages={st} />
      {who === 'all' && agents.length > 0 && <><div className="eyebrow">By agent</div>
        <table className="rt"><thead><tr><th>Agent</th><th>Pace</th><th></th><th>Questions</th><th>Longest stretch</th><th>Fastest part</th><th>Timed</th></tr></thead>
          <tbody>{agents.map(g => <tr key={g.id}><td>{name(g.id)}</td><td><b>{g.wpm ?? '—'}</b></td><td>{g.wpm ? <Zone wpm={g.wpm} /> : null}</td><td>{g.questions ?? '—'}</td>
            <td>{clockTxt(g.longest)}</td><td>{g.fastest ? `${g.fastest.stage} (${g.fastest.wpm})` : '—'}</td><td>{g.n}</td></tr>)}</tbody></table></>}
      {missing > 0 && <p className="hint">{missing} presentation{missing === 1 ? '' : 's'} not timed yet: the full transcript isn&rsquo;t saved. Check now on this tab fills them in.</p>}
      <p className="hint">Pace by part comes from presentations that have a game film. Open one on Game film to add it.</p>
    </div>}
  </Panel>;
}

export type { Pace };
