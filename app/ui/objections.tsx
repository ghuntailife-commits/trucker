'use client';
// Objections (George, 2026-12-12; lives on the Ask Spotter page): during a presentation, one tap on the objection shows why it comes up,
// what our own agents said when it closed, and expert responses to say, each credited to its method.
import { useEffect, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { METHODS, OBJECTIONS_LIBRARY, type Objection } from '../../src/coach/objections';
import type { TeamObjection } from '../../src/coach/teamRebuttals';

let teamCache: { at: number; v: TeamObjection[] } | null = null;
async function loadTeam(): Promise<TeamObjection[]> {
  if (!LIVE) return [];
  if (teamCache && Date.now() - teamCache.at < 600_000) return teamCache.v;
  const { data } = await db().auth.getSession();
  const t = data.session?.access_token;
  if (!t) return [];
  const r = await fetch('/api/coach/objections', { headers: { Authorization: `Bearer ${t}` } }).then(x => x.json()).catch(() => ({}));
  teamCache = { at: Date.now(), v: (r as { team?: TeamObjection[] }).team ?? [] };
  return teamCache.v;
}

/** Ask Spotter > Objections: tap what the client said; see why, what closed for our team, and what to say. */
export function ObjectionsPick({ onAsk }: { onAsk?: (q: string) => void }) {
  const [pick, setPick] = useState<Objection | null>(null);
  const [team, setTeam] = useState<TeamObjection[]>([]);
  useEffect(() => { void loadTeam().then(setTeam); }, []);
  useEffect(() => {
    if (!pick) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPick(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [pick]);
  const t = pick ? team.find(x => x.id === pick.id) : undefined;
  return <div className="objinline">
    {!pick ? <>
      <h3>What did they say?</h3>
      <p className="muted small">Tap the objection you just heard on the presentation.</p>
      <div className="objchips">{OBJECTIONS_LIBRARY.map(o => <button key={o.id} className="chip" onClick={() => setPick(o)}>{o.label}</button>)}</div>
    </> : <div className="objbody">
      <button className="linkish" onClick={() => setPick(null)}>&larr; All objections</button>
      <h3>{pick.label}</h3>
      <p className="muted small">{pick.why}</p>
      <p className="small"><b>Listen for:</b> {pick.listen}</p>
      {!!t?.best.length && <>
        <div className="cheye c-green">What closed for our team</div>
        {t.best.slice(0, 3).map((b, i) => <blockquote key={i} className="objsay">&ldquo;{b.said}&rdquo;<cite>{b.agent}{b.sold ? ', sold' : ', turned it around'}</cite></blockquote>)}
      </>}
      <div className="cheye">Say this</div>
      {pick.responses.map((r, i) => <blockquote key={i} className="objsay">&ldquo;{r.say}&rdquo;
        <cite>{METHODS[r.method].name} &middot; {METHODS[r.method].who}</cite>{r.note && <small className="muted">{r.note}</small>}</blockquote>)}
      <p className="small"><b>Avoid:</b> {pick.avoid}</p>
      {onAsk && <button className="btn" onClick={() => onAsk(`The client said "${pick.sounds[0]}". What's the best way to handle it on an AIL presentation?`)}>Ask Spotter about this</button>}
    </div>}
  </div>;
}

/** Coaching > Library: every objection, open one to see the responses (same content as the button). */
export function ObjectionLibrary() {
  const [team, setTeam] = useState<TeamObjection[]>([]);
  useEffect(() => { void loadTeam().then(setTeam); }, []);
  return <section className="objlib">
    <h3>Objections on the presentation</h3>
    <p className="muted small">The most common objections, why they come up, and what to say: proven methods from sales experts and, once our presentations show it, what closed for our own team. The same list is on the Objections tab in Ask Spotter.</p>
    {OBJECTIONS_LIBRARY.map(o => { const t = team.find(x => x.id === o.id);
      return <details key={o.id} className="objitem"><summary><b>{o.label}</b>{t?.heard ? <span className="muted small"> &middot; heard {t.heard}&times; on our presentations</span> : null}</summary>
        <p className="muted small">{o.why}</p><p className="small"><b>Listen for:</b> {o.listen}</p>
        {t?.best.slice(0, 3).map((b, i) => <blockquote key={`t${i}`} className="objsay">&ldquo;{b.said}&rdquo;<cite>{b.agent}{b.sold ? ', sold' : ', turned it around'}</cite></blockquote>)}
        {o.responses.map((r, i) => <blockquote key={i} className="objsay">&ldquo;{r.say}&rdquo;<cite>{METHODS[r.method].name} &middot; {METHODS[r.method].who}, {METHODS[r.method].from}</cite>{r.note && <small className="muted">{r.note}</small>}</blockquote>)}
        <p className="small"><b>Avoid:</b> {o.avoid}</p>
      </details>; })}
  </section>;
}
