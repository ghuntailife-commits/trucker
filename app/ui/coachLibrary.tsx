'use client';
// Coaching > Library (George, 2026-12-02 overhaul): the coaching knowledge base. The presentation slide by slide (what
// each part is for, from George's Hardcard & Catch-Up deck), then the Team Playbook: objections with the answers that
// work, openers, tips, and George's own teachings (Teach the coach, admin only). The "What top sellers do" cards grow
// over time (src/coach/knowledge.ts): research cards, weekly "From our team" cards, and George can hide any card.
import { useEffect, useState } from 'react';
import { PRES_STAGES } from '../../src/meet/present';
import { STAGE_GUIDE } from '../../src/coach/library';
import { PlaybookView } from './playbook';
import { Panel } from './charts';
import { BENCH_GROUPS, groupOf, type BenchGroup } from '../../src/coach/benchmarks';
import { allCards, type Knowledge } from '../../src/coach/knowledge';
import { demoKnowledge } from '../../src/coach/knowledgeDemo';
import { LIVE } from '../../src/live/supabase';
import { hideKnowledge, learnKnowledgeNow, loadKnowledge } from '../../src/live/coachClient';
import { TZ } from './shared';

const when = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });

export function LibraryView({ agent, admin, now }: { agent: string; admin: boolean; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [grp, setGrp] = useState<BenchGroup | 'all' | 'new'>('all');
  const [k, setK] = useState<Knowledge | null>(LIVE ? null : demoKnowledge(now));
  const [showHidden, setShowHidden] = useState(false);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { if (LIVE) loadKnowledge().then(setK).catch(() => {}); }, []);
  const cards = allCards(k, now, true);
  const hid = new Set(k?.hidden ?? []);
  const shown = cards.filter(c => !hid.has(c.id));
  const hidden = cards.filter(c => hid.has(c.id));
  const tabs = ([['all', 'All'], ...(shown.some(c => c.isNew) ? [['new', 'New']] : []), ...BENCH_GROUPS] as [BenchGroup | 'all' | 'new', string][])
    .map(([key, l]) => [key, l, key === 'all' ? shown.length : key === 'new' ? shown.filter(c => c.isNew).length : shown.filter(c => groupOf(c) === key).length] as const)
    .filter(([key, , n]) => key === 'all' || n > 0 || key === 'team');
  const list = (showHidden ? hidden : shown).filter(c => showHidden || grp === 'all' || (grp === 'new' ? c.isNew : groupOf(c) === grp));
  const hide = async (id: string, h: boolean) => {
    if (!LIVE) { setK(x => x && { ...x, hidden: h ? [...x.hidden, id] : x.hidden.filter(i => i !== id) }); return; }
    try { setK(await hideKnowledge(id, h)); } catch (e) { setMsg((e as Error).message); }
  };
  const learn = async () => {
    if (!LIVE) { setMsg('Demo: in the live app this counts the team’s presentations and writes the From our team cards.'); return; }
    setBusy(true); setMsg('');
    const r = await learnKnowledgeNow();
    setBusy(false);
    setMsg(r.error ?? r.message ?? `Done. Read ${r.presentations} presentations; ${r.cards} team cards.`);
    loadKnowledge().then(setK).catch(() => {});
  };
  const teamCount = shown.filter(c => c.origin === 'team').length;
  return <>
    <div className="rgrid">
      <Panel span={4} title="What top sellers do" meta="From studies of millions of sales calls, well-known sales experts, and our own presentations. New cards come in every few days; the coach uses them all.">
        <div className="benchbar">
          <div className="seg mini benchseg">{tabs.map(([key, l, n]) =>
            <button key={key} className={!showHidden && grp === key ? 'on' : ''} onClick={() => { setShowHidden(false); setGrp(key); }}>{l} <span className="muted">{n}</span></button>)}
            {admin && hidden.length > 0 && <button className={showHidden ? 'on' : ''} onClick={() => setShowHidden(v => !v)}>Hidden <span className="muted">{hidden.length}</span></button>}</div>
          {admin && <span className="benchlearn">
            {k?.updatedAt ? <span className="muted">Team cards updated {when.format(k.updatedAt)}</span> : null}
            <button className="btn sm" disabled={busy} onClick={learn} title="Count what our sold presentations did differently and write or refresh the From our team cards. Runs by itself every week.">{busy ? 'Reading presentations…' : 'Learn from our presentations'}</button></span>}
        </div>
        {msg && <p className="hint benchmsg">{msg}</p>}
        {grp === 'team' && !showHidden && !teamCount && <p className="hint benchmsg">Once a week Dispatch counts what our sold presentations did differently from the rest (spouse there, asked for the sale, length, talking share, pace) and writes cards here. They start once there are 10 presentations with a clear result.</p>}
        <div className="bench">{list.map(b => <article key={b.id} className={`benchc${b.origin === 'team' ? ' team' : ''}`}>
          <span className="muted benchtopic">{b.origin === 'team' ? 'Our team · ' : ''}{b.topic}{b.isNew && <span className="spill mini green benchnew">New</span>}
            {admin && <button className="linkish benchx" onClick={() => hide(b.id, !showHidden)} title={showHidden ? 'Show this card again' : 'Hide this card from everyone and from the coach'}>{showHidden ? 'Show again' : 'Hide'}</button>}</span>
          <b className="benchnum">{b.number}</b>
          <p>{b.what}</p>
          <p><b>Try:</b> {b.try}</p>
          {b.measured && <p className="muted benchme">{b.measured}</p>}
          {b.evidence && <p className="muted benchme">{b.evidence}.</p>}
          {b.sources.length > 0 && <p className="benchsrc">{b.sources.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer">{x.name}</a>)}</p>}
        </article>)}</div>
      </Panel>
      <Panel span={4} title="The presentation, slide by slide" meta="What each part is for. Tap one to read it.">
        <div className="libstages">{PRES_STAGES.map((st, i) => <button key={st} className={`libst${open === st ? ' on' : ''}`} onClick={() => setOpen(open === st ? null : st)}>
          <span className="muted">{i + 1}</span><b>{st}</b>{open === st && <span className="libwhy">{STAGE_GUIDE[st]}</span>}</button>)}</div>
      </Panel>
    </div>
    <PlaybookView agent={agent} admin={admin} now={now} noAsk />
  </>;
}
