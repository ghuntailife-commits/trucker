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

type LibTab = 'cards' | 'slides' | 'playbook';
const LIB_TABS: [LibTab, string][] = [['cards', 'What top sellers do'], ['slides', 'Slide by slide'], ['playbook', 'Team Playbook']];

/** Polish 2026-12-24 (George, D3): the Library was one page about nine screens tall. Now three parts, one at a time,
 * and the objections list moved out: Spotter's Rebuttals tab holds the team's saved answers (the only ones agents get). */
export function LibraryView({ agent, admin, now, onRebuttals }: { agent: string; admin: boolean; now: number; onRebuttals?: () => void }) {
  const [part, setPartRaw] = useState<LibTab>(() => { try { const v = localStorage.getItem('dispatch-coach-libtab'); return (LIB_TABS.some(([k]) => k === v) ? v : 'cards') as LibTab; } catch { return 'cards'; } });
  const setPart = (t: LibTab) => { setPartRaw(t); try { localStorage.setItem('dispatch-coach-libtab', t); } catch { /* */ } };
  const [open, setOpen] = useState<string | null>(null);
  const [grp, setGrp] = useState<BenchGroup | 'all' | 'new'>('all');
  const [k, setK] = useState<Knowledge | null>(LIVE ? null : demoKnowledge(now));
  const [showHidden, setShowHidden] = useState(false);
  const [all, setAll] = useState(false);   // 12 cards at first, then Show all (the list runs past 60)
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
    <div className="libhead">
      <div className="seg mini libtabs" role="tablist" aria-label="Library">
        {LIB_TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={part === k} className={part === k ? 'on' : ''} onClick={() => setPart(k)}>{l}</button>)}
      </div>
      {onRebuttals && <p className="librebs"><span className="muted">Objections and what to say are in Spotter, with the team&rsquo;s saved rebuttals.</span>
        <button className="btn sm" onClick={onRebuttals}>Open Rebuttals</button></p>}
    </div>
    {part === 'cards' && <div className="rgrid">
      <Panel span={4} title="What top sellers do" meta="From studies of millions of sales calls, well-known sales experts, and our own presentations. New cards come in every few days; the coach uses them all.">
        <div className="benchbar">
          <div className="seg mini benchseg">{tabs.map(([key, l, n]) =>
            <button key={key} className={!showHidden && grp === key ? 'on' : ''} onClick={() => { setShowHidden(false); setGrp(key); setAll(false); }}>{l} <span className="muted">{n}</span></button>)}
            {admin && hidden.length > 0 && <button className={showHidden ? 'on' : ''} onClick={() => setShowHidden(v => !v)}>Hidden <span className="muted">{hidden.length}</span></button>}</div>
          {admin && <span className="benchlearn">
            {k?.updatedAt ? <span className="muted">Team cards updated {when.format(k.updatedAt)}</span> : null}
            <button className="btn sm" disabled={busy} onClick={learn} title="Count what our sold presentations did differently and write or refresh the From our team cards. Runs by itself every week.">{busy ? 'Reading presentations…' : 'Learn from our presentations'}</button></span>}
        </div>
        {msg && <p className="hint benchmsg">{msg}</p>}
        {grp === 'team' && !showHidden && !teamCount && <p className="hint benchmsg">Once a week Dispatch counts what our sold presentations did differently from the rest (spouse there, asked for the sale, length, talking share, pace) and writes cards here. They start once there are 10 presentations with a clear result.</p>}
        <div className="bench">{(all ? list : list.slice(0, 12)).map(b => <article key={b.id} className={`benchc${b.origin === 'team' ? ' team' : ''}`}>
          <span className="muted benchtopic">{b.origin === 'team' ? 'Our team · ' : ''}{b.topic}{b.isNew && <span className="spill mini green benchnew">New</span>}
            {admin && <button className="linkish benchx" onClick={() => hide(b.id, !showHidden)} title={showHidden ? 'Show this card again' : 'Hide this card from everyone and from the coach'}>{showHidden ? 'Show again' : 'Hide'}</button>}</span>
          <b className="benchnum">{b.number}</b>
          <p>{b.what}</p>
          <p><b>Try:</b> {b.try}</p>
          {b.measured && <p className="muted benchme">{b.measured}</p>}
          {b.evidence && <p className="muted benchme">{b.evidence}.</p>}
          {b.sources.length > 0 && <p className="benchsrc">{b.sources.map((x, i) => x.url ? <a key={i} href={x.url} target="_blank" rel="noreferrer">{x.name}</a> : <span key={i} className="srcplain">{x.name}</span>)}</p>}
        </article>)}</div>
        {!all && list.length > 12 && <div className="benchmore"><button className="btn" onClick={() => setAll(true)}>Show all {list.length} cards</button></div>}
      </Panel>
    </div>}
    {part === 'slides' && <div className="rgrid">
      <Panel span={4} title="The presentation, slide by slide" meta="What each part is for. Tap one to read it.">
        <div className="libstages">{PRES_STAGES.map((st, i) => <button key={st} className={`libst${open === st ? ' on' : ''}`} onClick={() => setOpen(open === st ? null : st)}>
          <span className="muted">{i + 1}</span><b>{st}</b>{open === st && <span className="libwhy">{STAGE_GUIDE[st]}</span>}</button>)}</div>
      </Panel>
    </div>}
    {part === 'playbook' && <PlaybookView agent={agent} admin={admin} now={now} noAsk />}
  </>;
}
