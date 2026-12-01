'use client';
// The page behind an agent's booking link (George, 2026-12-01): pick a day, pick an open time, leave a name and
// number, done. Times show in the visitor's own time zone. Data comes from /api/book/<token>.
import { useEffect, useMemo, useState } from 'react';
import { BRAND } from './legal';

type Info = { name: string; title: string; note: string; tz: string; open: number[] };
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'America/New_York'; } };

export function BookPage({ token }: { token: string }) {
  const tz = useMemo(myTz, []);
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState('');
  const [day, setDay] = useState('');
  const [at, setAt] = useState<number | null>(null);
  const [f, setF] = useState({ first: '', last: '', phone: '', email: '', note: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [formErr, setFormErr] = useState('');
  const dayKey = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
  const load = () => fetch(`/api/book/${encodeURIComponent(token)}`).then(r => r.json()).then((j: Info & { error?: string }) => {
    if (j.error) { setErr(j.error); return; }
    setInfo(j); setDay(d => d || (j.open.length ? dayKey(j.open[0]) : ''));
  }, () => setErr('Could not load open times. Please try again.'));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => { const m = new Map<string, number[]>(); for (const t of info?.open ?? []) { const k = dayKey(t); m.set(k, [...(m.get(k) ?? []), t]); } return m; }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o });
  const zone = fmt({ timeZoneName: 'short' }).formatToParts(Date.now()).find(p => p.type === 'timeZoneName')?.value ?? '';
  const book = async () => {
    if (at == null) return;
    setBusy(true); setFormErr('');
    try {
      const r = await fetch(`/api/book/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, at }) });
      const j = await r.json() as { ok?: boolean; error?: string; open?: number[] };
      if (j.ok) setDone(at);
      else { setFormErr(j.error ?? 'Could not book that time.'); if (j.open && info) { setInfo({ ...info, open: j.open }); if (!j.open.includes(at)) setAt(null); } }
    } catch { setFormErr('Could not reach us. Please try again.'); }
    finally { setBusy(false); }
  };

  return <main className="book">
    <p className="legal-brand">{BRAND}</p>
    {err ? <><h1>Booking link</h1><p className="book-err">{err}</p></>
    : !info ? <p className="hint">Loading open times…</p>
    : done != null ? <div className="book-done"><h1>You&rsquo;re booked</h1>
        <p><b>{fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(done)} at {fmt({ hour: 'numeric', minute: '2-digit' }).format(done)} {zone}</b></p>
        <p>{info.name || 'Your agent'} will call you at {f.phone}. If something comes up, just reply to their text or call them back.</p></div>
    : <>
      <h1>{info.title || 'Book a time'}</h1>
      <p className="lede">{info.name ? `Pick a time that works for you and ${info.name} will call you then.` : 'Pick a time that works for you and we will call you then.'} Times are in your time zone ({zone}). Each call takes about 30 minutes.</p>
      {info.note && <p>{info.note}</p>}
      {!info.open.length ? <p className="book-err">No open times right now. Please check back soon.</p> : <>
        <div className="book-days" role="tablist" aria-label="Day">
          {[...days.keys()].map(k => { const t = days.get(k)![0]; return <button key={k} className={k === day ? 'on' : ''} onClick={() => { setDay(k); setAt(null); }}>
            <small>{fmt({ weekday: 'short' }).format(t)}</small><b>{fmt({ day: 'numeric' }).format(t)}</b><small>{fmt({ month: 'short' }).format(t)}</small></button>; })}
        </div>
        <div className="book-times">{(days.get(day) ?? []).map(t => <button key={t} className={t === at ? 'on' : ''} onClick={() => setAt(t)}>{fmt({ hour: 'numeric', minute: '2-digit' }).format(t)}</button>)}</div>
        {at != null && <div className="book-form">
          <h2>{fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(at)} at {fmt({ hour: 'numeric', minute: '2-digit' }).format(at)}</h2>
          <div className="book-row"><label><span>First name</span><input value={f.first} onChange={e => setF({ ...f, first: e.target.value })} autoComplete="given-name" /></label>
            <label><span>Last name</span><input value={f.last} onChange={e => setF({ ...f, last: e.target.value })} autoComplete="family-name" /></label></div>
          <label><span>Phone</span><input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="(555) 555-0123" /></label>
          <label><span>Email (optional)</span><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} inputMode="email" autoComplete="email" /></label>
          <label><span>Anything we should know? (optional)</span><input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
          <input className="book-hp" tabIndex={-1} aria-hidden="true" value={f.website} onChange={e => setF({ ...f, website: e.target.value })} autoComplete="off" />
          {formErr && <p className="book-err">{formErr}</p>}
          <button className="btn primary" disabled={busy} onClick={() => void book()}>{busy ? 'Booking…' : 'Book this time'}</button>
          <p className="hint">By booking you agree we can call and text you about this appointment. See our <a href="/privacy">privacy policy</a>.</p>
        </div>}
      </>}
    </>}
  </main>;
}
