'use client';
// Coaching > Presentations scorecard (George, 2026-12-02): how each part of the Hardcard & Catch-Up deck went, the
// strongest and weakest slides, objections and the answers that turned them around, plans offered, buying signals,
// and (for George) agent by agent. Built from Claude's read of each Meet transcript (src/meet/present.ts scoreSums).
import type { ReactNode } from 'react';
import { scoreSums, PRES_STAGES, type PresRow, type PresTags, type StageScore } from '../../src/meet/present';
import { Panel, Kpi, Rows, pctTxt } from './charts';

type Row = PresRow & { agentId: string };
const one = (n: number | null, d = 1) => (n == null ? '—' : (Math.round(n * 10 ** d) / 10 ** d).toString());
const money = (n: number | null | undefined) => (n ? `$${(Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}` : '—');
const tone = (sc: number | null) => (sc == null ? 'grey' : sc >= 4 ? 'green' : sc >= 3 ? 'amber' : 'red');

export function ScoreSections({ rows, who, me, name }: { rows: Row[]; who: string; me: string; name: (id: string) => string }) {
  const tags = rows.filter(r => r.tags).map(r => r.tags!);
  const s = scoreSums(tags);
  const you = who === me ? 'You' : who === 'all' ? 'The team' : name(who);
  const your = who === me ? 'your' : who === 'all' ? "the team's" : `${name(who)}'s`;
  if (!s.scored) return <Panel span={4} title="Slide-by-slide scorecard">
    <p className="hint pad16">{rows.length ? 'Claude is re-reading these presentations to score each slide. The scorecard fills in over the next few checks; Check now below speeds it up.' : 'Shows once a presentation has been read.'}</p></Panel>;

  const top = s.objAnswers[0];
  const weak = s.weakest[0], strong = s.strongest[0];
  const focus: ReactNode[] = [];
  if (weak) focus.push(<li key="w"><b className="c-pres">Work on {weak.stage}.</b> It scores {one(weak.avg)} of 5{weak.notes[0] ? `: ${weak.notes[0]}` : '.'}</li>);
  if (s.skipped.length) focus.push(<li key="s"><b className="c-pres">Often skipped:</b> {s.skipped.join(', ')}.</li>);
  if (top) focus.push(<li key="o"><b>Top objection: {top.objection}</b> ({top.n}×, turned around {pctTxt(top.saved, top.n)}).{top.best ? <> What worked: &ldquo;{top.best.agentSaid}&rdquo;</> : ' No answer has turned it around yet.'}</li>);
  if (strong) focus.push(<li key="g"><b className="c-sold">Keep doing {strong.stage}.</b> It scores {one(strong.avg)} of 5{strong.notes[0] ? `: ${strong.notes[0]}` : '.'}</li>);
  if (s.referralsAsked < s.scored) focus.push(<li key="r"><b>Referrals:</b> asked on {s.referralsAsked} of {s.scored} presentations ({s.referrals} given).</li>);

  const maxObj = Math.max(1, ...s.objAnswers.map(o => o.n)), maxSig = Math.max(1, ...s.signals.map(x => x.n));
  return <>
    <Panel span={4} title={`${who === me ? 'Your' : your[0].toUpperCase() + your.slice(1)} coaching focus`} meta={`From ${s.scored} scored presentation${s.scored === 1 ? '' : 's'}`}>
      <ul className="tiplist focus">{focus}</ul>
    </Panel>
    <div className="span4 kgrid k4">
      <Kpi label="Presentation score" value={`${one(s.avgScore)}/10`} sub="Claude's overall read, average" />
      <Kpi label="Average length" value={s.avgMinutes ? `${Math.round(s.avgMinutes)} min` : '—'} sub="From hello to goodbye" />
      <Kpi label={`${you} talking`} value={s.avgTalk == null ? '—' : `${Math.round(s.avgTalk)}%`} sub="Share of the talking; aim for room to listen" />
      <Kpi label="Asked for referrals" value={pctTxt(s.referralsAsked, s.scored)} sub={`${s.referrals} referral${s.referrals === 1 ? '' : 's'} given`} />
    </div>
    <Panel span={4} title="Slide by slide" meta="Average score when covered, 1 to 5 · how often each part was covered">
      <div className="tscroll"><table className="rt">
        <thead><tr><th>#</th><th>Part of the deck</th><th>Covered</th><th style={{ width: '30%' }}>Score</th><th>What Claude noticed most recently</th></tr></thead>
        <tbody>{s.stages.map((x, i) => <tr key={x.stage}>
          <td className="muted">{i + 1}</td><td><b>{x.stage}</b></td>
          <td>{x.covered} of {x.seen} <span className="muted">({pctTxt(x.covered, x.seen)})</span></td>
          <td><span className="scorebar"><i className={tone(x.avg)} style={{ width: `${((x.avg ?? 0) / 5) * 100}%` }} /></span> <b>{one(x.avg)}</b></td>
          <td className="muted">{x.notes[x.notes.length - 1] ?? ''}</td></tr>)}</tbody>
      </table></div>
    </Panel>
    <Panel span={2} title="Strongest slides">
      {s.strongest.length ? <Rows hue="sold" head={['Part', 'Score', '', 'Covered']} rows={s.strongest.map(x => ({ label: x.stage, n: one(x.avg), frac: (x.avg ?? 0) / 5, right: pctTxt(x.covered, x.seen), tip: x.notes[0] }))} /> : <p className="hint pad16">Not enough yet.</p>}
    </Panel>
    <Panel span={2} title="Slides to work on">
      {s.weakest.length ? <Rows hue="noshow" head={['Part', 'Score', '', 'Covered']} rows={s.weakest.map(x => ({ label: x.stage, n: one(x.avg), frac: (x.avg ?? 0) / 5, right: pctTxt(x.covered, x.seen), tip: x.notes[0] }))} /> : <p className="hint pad16">Not enough yet.</p>}
    </Panel>
    <Panel span={4} title="Objections and the answers that worked" meta="Turned around = they kept moving toward buying after it">
      {s.objAnswers.length ? <div className="tscroll"><table className="rt">
        <thead><tr><th>Objection</th><th>Times</th><th style={{ width: '18%' }}></th><th>Turned around</th><th>Best answer so far</th></tr></thead>
        <tbody>{s.objAnswers.map(o => <tr key={o.objection}><td className="c-pres"><b>{o.objection}</b></td><td>{o.n}</td>
          <td><span className="scorebar"><i className="amber" style={{ width: `${(o.n / maxObj) * 100}%` }} /></span></td>
          <td>{pctTxt(o.saved, o.n)}</td><td>{o.best ? <>&ldquo;{o.best.agentSaid}&rdquo;</> : <span className="muted">None yet</span>}</td></tr>)}</tbody>
      </table></div> : <p className="hint pad16">No objections heard yet.</p>}
    </Panel>
    <Panel span={2} title="Plans offered" meta="Gold, Silver or Bronze, and how they closed">
      {s.plans.length ? <table className="rt"><thead><tr><th>Plan</th><th>Offered</th><th>Sold</th><th>Close rate</th><th>Avg monthly</th></tr></thead>
        <tbody>{s.plans.map(p => <tr key={p.plan}><td><b>{p.plan}</b></td><td>{p.offered}</td><td>{p.sold}</td><td>{pctTxt(p.sold, p.offered)}</td><td>{money(p.monthly)}</td></tr>)}</tbody></table>
        : <p className="hint pad16">No plans offered in these presentations yet.</p>}
      <table className="rt"><tbody>
        <tr><td>Spouse or partner on</td><td>{s.spouse} of {s.scored}</td><td className="muted">{s.spouse ? `${pctTxt(s.spouseSold, s.spouse)} of those sold` : ''}</td></tr>
        <tr><td>Sold after asking for the sale</td><td>{s.askedSold}</td><td className="muted">{s.notAskedSold ? `${s.notAskedSold} sold without a clear ask` : ''}</td></tr>
        <tr><td>Monthly premium sold</td><td>{money(s.soldMonthly)}</td><td className="muted">{s.soldMonthly ? `${money(s.soldMonthly * 12)} a year` : ''}</td></tr>
      </tbody></table>
    </Panel>
    <Panel span={2} title="Buying signals heard">
      {s.signals.length ? <Rows hue="sold" head={['Signal', 'Times', '', '']} rows={s.signals.slice(0, 8).map(x => ({ label: x.label, n: x.n, frac: x.n / maxSig, right: '' }))} />
        : <p className="hint pad16">None picked up yet.</p>}
    </Panel>
  </>;
}

/** George's view of everyone: agent by agent. */
export function AgentTable({ rows, name }: { rows: Row[]; name: (id: string) => string }) {
  const ids = [...new Set(rows.map(r => r.agentId))];
  const lines = ids.map(id => { const t = rows.filter(r => r.agentId === id && r.tags).map(r => r.tags!); const s = scoreSums(t);
    return { id, n: t.length, sold: t.filter(x => x.presOutcome === 'Sold').length, asked: t.filter(x => x.closeAsked).length, s }; }).sort((a, b) => b.n - a.n);
  return <Panel span={4} title="Agent by agent" meta="Who to coach on what">
    <div className="tscroll"><table className="rt">
      <thead><tr><th>Agent</th><th>Presentations</th><th>Sold</th><th>Asked for the sale</th><th>Score</th><th>Strongest</th><th>Weakest</th><th>Top objection</th></tr></thead>
      <tbody>{lines.map(l => <tr key={l.id}><td><b>{name(l.id)}</b></td><td>{l.n}</td><td>{l.sold} <span className="muted">({pctTxt(l.sold, l.n)})</span></td><td>{pctTxt(l.asked, l.n)}</td>
        <td>{l.s.avgScore == null ? '—' : `${one(l.s.avgScore)}/10`}</td><td className="c-sold">{l.s.strongest[0]?.stage ?? '—'}</td><td className="c-pres">{l.s.weakest[0]?.stage ?? '—'}</td>
        <td>{l.s.objAnswers[0]?.objection ?? '—'}</td></tr>)}</tbody>
    </table></div>
  </Panel>;
}

/** One presentation's scorecard, inside its open card. */
export function OneScorecard({ t }: { t: PresTags }) {
  if (t.v !== 2 || !t.stages?.length) return null;
  const facts: [string, ReactNode][] = [
    ['Score', t.score ? `${t.score}/10` : '—'], ['Length', t.minutes ? `${t.minutes} min` : '—'], ['Agent talking', t.talkShare == null ? '—' : `${t.talkShare}%`],
    ['Plan offered', t.planOffered ?? '—'], ['Plan chosen', t.planChosen ?? '—'], ['Monthly', money(t.monthly)],
    ['Spouse on', t.spouse ? 'Yes' : 'No'], ['Referrals', t.referralsAsked ? `Asked · ${t.referrals ?? 0} given` : 'Not asked'],
  ];
  const by = new Map(t.stages.map(x => [x.stage, x] as [string, StageScore]));
  return <>
    <div className="pzfacts">{facts.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    <div className="eyebrow">Slide by slide</div>
    <div className="pzstages">{PRES_STAGES.map(k => { const x = by.get(k); return <div key={k} className={`pzst ${x?.covered ? tone(x.score) : 'grey'}`} title={x?.note ?? ''}>
      <span>{k}</span><b>{x?.covered ? `${x.score}/5` : 'Skipped'}</b>{x?.note && <small>{x.note}</small>}</div>; })}</div>
    {(t.strengths?.length || t.improve?.length) ? <div className="pzcols">
      {!!t.strengths?.length && <div><div className="eyebrow">Strengths</div><ul>{t.strengths.map((x, i) => <li key={i} className="c-sold">{x}</li>)}</ul></div>}
      {!!t.improve?.length && <div><div className="eyebrow">To improve</div><ul>{t.improve.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
    </div> : null}
    {!!t.signals?.length && <p className="muted">Buying signals: {t.signals.join(' · ')}</p>}
  </>;
}
