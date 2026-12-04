'use client';
// Coaching > Library (George, 2026-12-02 overhaul): the coaching knowledge base. The presentation slide by slide (what
// each part is for, from George's Hardcard & Catch-Up deck), then the Team Playbook: objections with the answers that
// work, openers, tips, and George's own teachings (Teach the coach, admin only).
import { useState } from 'react';
import { PRES_STAGES } from '../../src/meet/present';
import { STAGE_GUIDE } from '../../src/coach/library';
import { PlaybookView } from './playbook';
import { Panel } from './charts';
import { BENCHMARKS, BENCH_GROUPS, groupOf, type BenchGroup } from '../../src/coach/benchmarks';

export function LibraryView({ agent, admin, now }: { agent: string; admin: boolean; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [grp, setGrp] = useState<BenchGroup | 'all'>('all');
  return <>
    <div className="rgrid">
      <Panel span={4} title="What top sellers do" meta="From studies of millions of recorded sales calls. The coach uses these too.">
        <div className="seg mini benchseg">{([['all', 'All'], ...BENCH_GROUPS] as [BenchGroup | 'all', string][]).map(([k, l]) =>
          <button key={k} className={grp === k ? 'on' : ''} onClick={() => setGrp(k)}>{l} <span className="muted">{k === 'all' ? BENCHMARKS.length : BENCHMARKS.filter(b => groupOf(b) === k).length}</span></button>)}</div>
        <div className="bench">{BENCHMARKS.filter(b => grp === 'all' || groupOf(b) === grp).map(b => <article key={b.id} className="benchc">
          <span className="muted benchtopic">{b.topic}</span>
          <b className="benchnum">{b.number}</b>
          <p>{b.what}</p>
          <p><b>Try:</b> {b.try}</p>
          {b.measured && <p className="muted benchme">{b.measured}</p>}
          <p className="benchsrc">{b.sources.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer">{x.name}</a>)}</p>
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
