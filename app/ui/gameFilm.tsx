'use client';
// Coaching > Game film (George, 2026-12-02): one presentation as a timeline of moments, like reviewing tape after a
// game. Tap a moment to read what was said, the tip and a better line; with a Meet recording it plays from there.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import type { PresRow } from '../../src/meet/present';
import { demoPresentations } from '../../src/meet/presDemo';
import { matchContact } from '../../src/quo/quo';
import { LIVE } from '../../src/live/supabase';
import { loadFilm, loadPresentations } from '../../src/live/coachClient';
import { clockTxt, KIND_LABEL, stageSpans, type Film, type MomentKind } from '../../src/coach/film';
import { demoFilm, DEMO_PACE } from '../../src/coach/filmDemo';
import { PaceView } from './pace';
import type { PaceRow } from '../../src/live/coachClient';
import { TZ } from './shared';
import { ContactPick } from './presentations';
import type { GoogleCal } from '../../src/live/useGoogleCalendar';

const md = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const DAY = 86_400_000;
const tone = (o: string) => (o === 'Sold' ? 'green' : o === 'Follow-up set' ? 'amber' : o === 'No sale' ? 'red' : 'grey');
type Row = PresRow & { agentId: string };

export function GameFilm({ me, who, agents, contacts, now, days, pick, cal }: { me: AgentSetting; who: string; agents: AgentSetting[]; contacts: Contact[]; now: number; days: number; pick?: string | null; cal?: GoogleCal }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<string | null>(pick ?? null);
  const [film, setFilm] = useState<Film | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [pace, setPace] = useState<PaceRow['pace'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mi, setMi] = useState(0);
  const [note, setNote] = useState('');
  const vid = useRef<HTMLVideoElement>(null);
  const [fixing, setFixing] = useState(false);   // matched to the wrong contact (George, 2026-12-02: Eva Jones showed as Jestyn Williams)
  // a Meet started but the client never came (George, 2026-12-20): take it out of Game film and Presentations for good
  const [dropAsk, setDropAsk] = useState(false);
  const notPres = () => {
    setDropAsk(false);
    if (!row) return;
    void cal?.meetAssign(row.id.replace(/^meet:/, ''), 'skip');
    setRows(rs => rs?.filter(r => r.id !== row.id) ?? rs); setSel(null); setFilm(null); setVideo(null);
  };
  const reassign = (c: Contact) => {
    setFixing(false);
    if (!row) return;
    void cal?.meetAssign(row.id.replace(/^meet:/, ''), { id: c.id, n: `${c.first} ${c.last}`.trim(), p: c.phone }, { phone: row.phone, at: row.at });
    setRows(rs => rs?.map(r => r.id === row.id ? { ...r, phone: c.phone, title: `${c.first} ${c.last}` } : r) ?? rs);
  };

  useEffect(() => {
    let alive = true;
    const since = now - Math.max(days, 30) * DAY;
    if (!LIVE) { setRows(demoPresentations(me.id, now)); return; }
    setRows(null);
    loadPresentations(who === 'all' ? null : who, since).then(r => { if (alive) setRows(r); }).catch(e => { if (alive) { setErr(e.message); setRows([]); } });
    return () => { alive = false; };
  }, [who, days]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pick) setSel(pick); }, [pick]);
  useEffect(() => { if (!sel && rows?.length) setSel(rows[0].id); }, [rows, sel]);
  const row = rows?.find(r => r.id === sel) ?? null;

  const open = async (action: 'load' | 'redo' = 'load') => {
    if (!row) return;
    setErr(''); setMi(0);
    if (!LIVE) { setFilm(demoFilm(row.id)); setVideo(null); setPace(DEMO_PACE[row.id] ?? null); if (!demoFilm(row.id)) setErr('Demo: game film is shown on the first presentation (Sam Testwell).'); return; }
    setBusy(true); if (action === 'load') { setFilm(null); setVideo(null); setPace(null); }
    const r = await loadFilm(row.agentId, row.id, action);
    setBusy(false);
    if (r.error) return setErr(r.error);
    setFilm(r.film ?? null); setVideo(r.video ?? null); setPace(r.pace ?? null);
  };
  useEffect(() => { void open(); }, [row?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const addNote = async () => {
    const t = note.trim();
    if (!t || !row || !film) return;
    if (!LIVE) { setFilm({ ...film, notes: { ...(film.notes ?? {}), [mi]: [...(film.notes?.[mi] ?? []), { by: me.id, at: Date.now(), text: t }] } }); setNote(''); return; }
    const r = await loadFilm(row.agentId, row.id, 'note', mi, t, film.madeAt);
    if (r.error) return setErr(r.error);
    if (r.film) setFilm(r.film); setNote('');
  };
  const play = (at: number) => { const v = vid.current; if (!v) return; v.currentTime = Math.max(0, at - 5); void v.play().catch(() => undefined); };
  const choose = (i: number) => { setMi(i); if (video && film) play(film.moments[i].at); };

  const name = (id: string) => agents.find(a => a.id === id)?.name ?? id;
  const whoOf = (r: Row) => { const x = r.agentId === me.id ? matchContact(contacts, r.phone) : undefined; return x ? `${x.first} ${x.last}` : r.title.replace(/^Presentation:\s*/i, '') || 'Presentation'; };
  const spans = useMemo(() => (film ? stageSpans(film) : []), [film]);
  const m = film?.moments[mi];
  const t = row?.tags;

  if (rows === null) return <div className="empty">Loading presentations…</div>;
  if (!rows.length) return <div className="empty">No presentations read yet. They show here once Google Meet transcripts come in.</div>;
  return <div className="film">
    <aside className="filmlist" aria-label="Presentations">
      {rows.map(r => <button key={r.id} className={`filmrow${r.id === sel ? ' on' : ''}`} onClick={() => setSel(r.id)}>
        <b>{whoOf(r)}</b>
        <span className="muted">{md.format(r.at)}{who === 'all' ? ` · ${name(r.agentId)}` : ''}</span>
        <span><span className={`spill mini ${tone(r.tags?.presOutcome ?? '')}`}>{r.tags?.presOutcome ?? 'Read'}</span>{r.tags?.score ? <span className="muted"> {r.tags.score}/10</span> : null}</span>
      </button>)}
    </aside>
    <main className="filmmain">
      {row && <div className="filmhead">
        <h2>{whoOf(row)}</h2>
        <span className="muted">{md.format(row.at)}{t?.minutes ? ` · ${t.minutes} min` : ''}{t?.monthly ? ` · $${t.monthly}/mo` : ''}{t?.referrals ? ` · ${t.referrals} referrals` : ''}</span>
        <span className={`spill mini ${tone(t?.presOutcome ?? '')}`}>{t?.presOutcome}</span>
        <span className="przsum" />
        {row.doc && <a href={row.doc} target="_blank" rel="noreferrer">Open the transcript</a>}
        {LIVE && cal && row.agentId === me.id && <button className="linkish" onClick={() => setFixing(f => !f)}>Wrong contact?</button>}
        {LIVE && cal && row.agentId === me.id && <button className="linkish" onClick={() => setDropAsk(a => !a)} title="They didn't show, or this meeting wasn't a presentation">Not a presentation?</button>}
      </div>}
      {dropAsk && row && <p className="warnline">Take this meeting out of Game film and Presentations? Use it when the client didn&rsquo;t show or it wasn&rsquo;t a presentation. It won&rsquo;t come back on the next check.{' '}
        <button className="btn sm danger" onClick={notPres}>Yes, it wasn&rsquo;t a presentation</button> <button className="btn sm" onClick={() => setDropAsk(false)}>Cancel</button></p>}
      {fixing && row && <ContactPick contacts={contacts} hint={row.title} onPick={reassign} />}
      {err && <p className="warnline">{err}</p>}
      {busy && <p className="hint">Claude is watching the tape and marking the moments. This takes about 30 seconds the first time.</p>}
      {film && <>
        {video ? <video ref={vid} className="filmvid" src={video} controls preload="metadata" />
          : <p className="hint filmnovid">No Meet recording found for this one, so there&rsquo;s no Play button. Turn on <b>Record</b> in Meet and the next ones will play here.</p>}
        <section className="filmline" aria-label="Timeline">
          <div className="filmtrack">
            {spans.map((s, i) => <div key={s.stage} className={`filmseg s${i % 2}`} style={{ left: `${s.from * 100}%`, width: `${(s.to - s.from) * 100}%` }} title={s.stage} />)}
            {film.moments.map((x, i) => <button key={i} className={`filmdot k-${x.kind}${i === mi ? ' on' : ''}`} style={{ left: `${Math.min(98.5, (x.at / film.seconds) * 100)}%` }}
              onClick={() => choose(i)} aria-label={`${clockTxt(x.at)} ${KIND_LABEL[x.kind]}: ${x.title}`} title={`${clockTxt(x.at)} · ${x.title}`} />)}
          </div>
          <div className="filmends"><span>0:00</span><span>{spans.map(s => s.stage).join(' → ')}</span><span>{clockTxt(film.seconds)}</span></div>
          <div className="filmkey">{(['strong', 'look', 'objection', 'close', 'referral'] as MomentKind[]).filter(k => film.moments.some(x => x.kind === k)).map(k => <span key={k}><i className={`filmdot k-${k} key`} />{KIND_LABEL[k]}</span>)}</div>
        </section>
        <div className="filmgrid">
          {m && <section className="filmcard">
            <div className={`filmeye k-${m.kind}`}>{KIND_LABEL[m.kind]} · {clockTxt(m.at)} · {m.stage}</div>
            <h3>{m.title}</h3>
            <blockquote className="askquote"><span>&ldquo;{m.quote}&rdquo;</span>{m.who && <cite>{m.who}</cite>}</blockquote>
            <p>{m.tip}</p>
            {m.better && <p className="filmbetter"><b>Try saying:</b> &ldquo;{m.better}&rdquo;</p>}
            <div className="filmbtns">
              {video && <button className="btn sm primary" onClick={() => play(m.at)}>Play this moment</button>}
              <button className="btn sm" disabled={mi === 0} onClick={() => choose(mi - 1)}>Previous</button>
              <button className="btn sm" disabled={mi >= film.moments.length - 1} onClick={() => choose(mi + 1)}>Next</button>
            </div>
            <div className="filmnotes">
              {(film.notes?.[mi] ?? []).map((n, i) => <p key={i}><b>{name(n.by)}:</b> {n.text}</p>)}
              <form onSubmit={e => { e.preventDefault(); void addNote(); }}>
                <label className="hint" htmlFor="filmnote">Note on this moment</label>
                <div className="filmnoterow"><input id="filmnote" className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="Love this, slow down here…" />
                  <button className="btn sm" disabled={!note.trim()}>Add note</button></div>
              </form>
            </div>
          </section>}
          <section className="filmmoments" aria-label="All moments">
            {film.moments.map((x, i) => <button key={i} className={`filmm${i === mi ? ' on' : ''}`} onClick={() => choose(i)}>
              <span className="muted">{clockTxt(x.at)}</span><i className={`filmdot k-${x.kind} key`} /><span>{x.title}</span></button>)}
          </section>
        </div>
        {!!film.earlier?.length && <section className="filmnotes">
          <h4>Notes from earlier moments</h4>
          {film.earlier.map((m,i) => <div key={i}><b>{clockTxt(m.at)} · {m.title}</b> {m.quote}
            {m.notes.map((n,j) => <p key={j}><b>{name(n.by)}:</b> {n.text}</p>)}</div>)}
        </section>}
        {t?.v === 2 && <section className="filmkpis">
          <div><b>{t.score ?? '—'}/10</b><span>overall</span></div>
          <div><b>{t.talkShare != null ? `${100 - t.talkShare}%` : '—'}</b><span>client talking</span></div>
          <div><b>{t.objections.length}</b><span>objection{t.objections.length === 1 ? '' : 's'}</span></div>
          <div><b>{t.referrals ?? 0}</b><span>referrals</span></div>
          {LIVE && <button className="btn sm" disabled={busy} onClick={() => void open('redo')}>Mark the moments again</button>}
        </section>}
      </>}
      {pace && <PaceView pace={pace} />}
    </main>
  </div>;
}
