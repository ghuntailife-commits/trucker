'use client';
// Contact library > Agents' lists (George, 2026-12-03): each agent's mix at a glance, to see who needs new contacts,
// who needs numbers found, whose list is worn out and who isn't dialing. Read only; Send opens the library picker.
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { AgentSetting, AgentId } from '../../src/team/agents';
import type { Contact } from '../../src/rules/types';
import { byNeed, FLAG_LABEL, FLAG_TONE, leadMix, WORN_DIALS, type Mix } from '../../src/admin/leadMix';
import { useSort } from './sort';

const SEGS: { k: keyof Mix; label: string; cls: string }[] = [
  { k: 'fresh', label: 'Fresh', cls: 'lm-fresh' }, { k: 'working', label: `In progress (1–${WORN_DIALS - 1} dials)`, cls: 'lm-work' },
  { k: 'worn', label: `Worn (${WORN_DIALS}+ dials)`, cls: 'lm-worn' }, { k: 'callbacks', label: 'Callbacks & booked', cls: 'lm-cb' },
  { k: 'resting', label: 'Resting', cls: 'lm-rest' }, { k: 'noNumber', label: 'No number', cls: 'lm-nonum' },
  { k: 'notInterested', label: 'Not interested', cls: 'lm-ni' }, { k: 'won', label: 'Sold or presented', cls: 'lm-won' },
];
const n = (x: number) => x.toLocaleString('en-US');

export function LeadOverview({ agents, contactsOf, now, onSend }: { agents: AgentSetting[]; contactsOf: (id: AgentId, now: number) => Promise<Contact[]>; now: number; onSend: (id: AgentId) => void }) {
  const [rows, setRows] = useState<{ a: AgentSetting; mix: Mix }[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    Promise.all(agents.map(async a => ({ a, mix: leadMix(await contactsOf(a.id, now).catch(() => []), now) })))
      .then(r => { if (alive) setRows(byNeed(r)); }).catch(e => { if (alive) { setErr((e as Error).message); setRows([]); } });
    return () => { alive = false; };
  }, [agents.map(a => a.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const { sorted, th } = useSort(rows ?? [], { name: r => r.a.name, total: r => r.mix.total, fresh: r => r.mix.fresh, days: r => r.mix.daysLeft ?? 9999,
    work: r => r.mix.working, worn: r => r.mix.worn, nonum: r => r.mix.noNumber, week: r => r.mix.dialedWeek, pace: r => r.mix.newPerDay });
  const team = useMemo(() => (rows ?? []).reduce((t, r) => ({ fresh: t.fresh + r.mix.fresh, worn: t.worn + r.mix.worn, noNumber: t.noNumber + r.mix.noNumber, needs: t.needs + (r.mix.flags.includes('needs') ? 1 : 0) }), { fresh: 0, worn: 0, noNumber: 0, needs: 0 }), [rows]);

  if (!rows) return <div className="empty">Reading every agent&rsquo;s list…</div>;
  return <section className="panel lmpanel">
    {err && <p className="warnline">{err}</p>}
    <div className="lmtop">
      <div><b>{team.needs}</b><span>agent{team.needs === 1 ? '' : 's'} need contacts</span></div>
      <div><b>{n(team.fresh)}</b><span>fresh on agents&rsquo; lists</span></div>
      <div><b>{n(team.worn)}</b><span>worn ({WORN_DIALS}+ dials, never reached)</span></div>
      <div><b>{n(team.noNumber)}</b><span>with no number</span></div>
    </div>
    <div className="lmkey">{SEGS.map(s => <span key={s.k}><i className={s.cls} />{s.label}</span>)}</div>
    <div className="tscroll">
      <table className="rt lmtable">
        <thead><tr>{th('name', 'Agent')}<th>Mix</th>{th('total', 'Contacts', 'num')}{th('fresh', 'Fresh', 'num')}{th('days', 'Days of fresh', 'num', 1)}{th('pace', 'New a day', 'num')}
          {th('work', 'In progress', 'num')}{th('worn', 'Worn', 'num')}{th('nonum', 'No number', 'num')}{th('week', 'Dialed this week', 'num')}<th>Flags</th><th /></tr></thead>
        <tbody>{sorted.map(({ a, mix }) => <Fragment key={a.id}>
          <tr className={`lmrow${open === a.id ? ' on' : ''}`} onClick={() => setOpen(open === a.id ? null : a.id)}>
            <td><b>{a.name}</b></td>
            <td className="lmbarcell"><div className="lmbar" title={SEGS.map(s => `${s.label}: ${n(mix[s.k] as number)}`).join('\n')}>
              {SEGS.map(s => (mix[s.k] as number) > 0 && <i key={s.k} className={s.cls} style={{ flexGrow: mix[s.k] as number }} />)}</div></td>
            <td className="num">{n(mix.total)}</td>
            <td className="num"><b>{n(mix.fresh)}</b></td>
            <td className={`num ${mix.daysLeft != null && mix.daysLeft < 5 ? 'c-red' : mix.daysLeft != null && mix.daysLeft < 10 ? 'c-pres' : ''}`}>{mix.daysLeft != null ? `${mix.daysLeft}` : '—'}</td>
            <td className="num muted">{mix.newPerDay || '—'}</td>
            <td className="num">{n(mix.working)}</td>
            <td className="num">{n(mix.worn)}</td>
            <td className="num">{n(mix.noNumber)}</td>
            <td className="num">{n(mix.dialedWeek)}</td>
            <td>{mix.flags.map(f => <span key={f} className={`spill mini ${FLAG_TONE[f]}`}>{FLAG_LABEL[f]}</span>)}</td>
            <td><button className="btn sm" onClick={e => { e.stopPropagation(); onSend(a.id); }} title={`Pick contacts from the library for ${a.name} (their licensed states)`}>Send</button></td>
          </tr>
          {open === a.id && <tr className="lmdetail"><td colSpan={12}><Detail mix={mix} name={a.name} /></td></tr>}
        </Fragment>)}</tbody>
      </table>
    </div>
    <p className="hint">Fresh = never dialed and has a number. Days of fresh = fresh left ÷ how many new contacts they started a day this week. Worn = dialed {WORN_DIALS}+ times and nobody ever answered. Click an agent for their states and how many times their contacts have been dialed.</p>
  </section>;
}

function Detail({ mix, name }: { mix: Mix; name: string }) {
  const max = Math.max(1, ...mix.byDials);
  return <div className="lmdet">
    <div>
      <div className="eyebrow">How many times {name.split(' ')[0]}&rsquo;s open contacts have been dialed</div>
      <div className="lmhist">{mix.byDials.map((v, i) => <div key={i} className="lmh" title={`${i === WORN_DIALS ? `${WORN_DIALS}+` : i} dial${i === 1 ? '' : 's'}: ${n(v)}`}>
        <span>{v ? n(v) : ''}</span><i className={i === 0 ? 'lm-fresh' : i >= WORN_DIALS ? 'lm-worn' : 'lm-work'} style={{ height: `${Math.max(v ? 4 : 0, (v / max) * 100)}%` }} /><small>{i === WORN_DIALS ? `${WORN_DIALS}+` : i}</small></div>)}</div>
    </div>
    <div>
      <div className="eyebrow">By state</div>
      <table className="rt"><thead><tr><th>State</th><th className="num">Fresh</th><th className="num">In progress</th><th className="num">Worn</th><th className="num">No number</th></tr></thead>
        <tbody>{mix.states.slice(0, 12).map(s => <tr key={s.state}><td>{s.state}</td><td className="num">{n(s.fresh)}</td><td className="num">{n(s.working)}</td><td className="num">{n(s.worn)}</td><td className="num">{n(s.noNumber)}</td></tr>)}</tbody></table>
    </div>
  </div>;
}
