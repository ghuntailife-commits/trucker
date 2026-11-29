'use client';
// "My AD&D" (George, 2026-11-28): the agent's side of the free $2,000 AD&D gift certificate, set up once. Their name as
// sponsor, their agent code for the bottom line, and an adopted signature (typed in a script or drawn). Every
// standard certificate in their emails then goes out filled in and signed.
import { useEffect, useRef, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { loadState, saveState } from '../../src/app-store/store';
import { AGENCY, AGENCY_PHONE, addReady, agentLine, type AddProfile } from '../../src/email/addCert';
import { Dialog } from './shared';

const key = (agent: string) => `dispatch-add-${agent}`;
const INK = '#1b2a6b';
const FONT = 'Dancing Script';

export async function loadAddProfile(agent: string): Promise<AddProfile | null> {
  return await loadState<AddProfile>(key(agent)).catch(() => null);
}

/** The ink on a canvas, cropped tight, as a PNG data URL ('' when the canvas is empty). */
function cropped(c: HTMLCanvasElement): string {
  const ctx = c.getContext('2d')!; const { width: w, height: h } = c;
  const px = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return '';
  const pad = 4, out = document.createElement('canvas');
  out.width = x1 - x0 + 1 + pad * 2; out.height = y1 - y0 + 1 + pad * 2;
  out.getContext('2d')!.drawImage(c, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

async function typedSignature(name: string): Promise<string> {
  if (!document.getElementById('sigfont')) {
    const l = document.createElement('link'); l.id = 'sigfont'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600&display=swap'; document.head.appendChild(l);
  }
  await document.fonts.load(`600 96px "${FONT}"`).catch(() => null);
  const c = document.createElement('canvas'); c.width = 1400; c.height = 220;
  const ctx = c.getContext('2d')!; ctx.fillStyle = INK; ctx.font = `600 120px "${FONT}", cursive`; ctx.textBaseline = 'middle';
  ctx.fillText(name.trim(), 20, 115);
  return cropped(c);
}

export function MyAddDialog({ agent, name, onClose, onSaved }: { agent: string; name: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const [p, setP] = useState<AddProfile | null>(null);
  const [mode, setMode] = useState<'type' | 'draw'>('type');
  const [typed, setTyped] = useState(name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pad = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  useEffect(() => { void loadAddProfile(agent).then(v => setP(v ?? { sponsor: name, code: '', sig: '' })); }, [agent, name]);
  // a typed signature follows the name as they type it
  useEffect(() => { if (mode !== 'type' || !typed.trim()) return; let live = true;
    const t = setTimeout(() => { void typedSignature(typed).then(sig => { if (live) setP(x => (x ? { ...x, sig } : x)); }); }, 250);
    return () => { live = false; clearTimeout(t); }; }, [typed, mode]);
  if (!p) return <Dialog title="My AD&D certificate" onClose={onClose}><p className="hint">Loading…</p></Dialog>;
  const set = (k: keyof AddProfile, v: string) => setP({ ...p, [k]: v });
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) * (e.currentTarget.width / r.width), (e.clientY - r.top) * (e.currentTarget.height / r.height)]; };
  const preview = async () => {
    setErr(''); setBusy(true);
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/email/add-cert', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
      if (!r.ok) { setErr(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Could not make the preview (${r.status})`); return; }
      window.open(URL.createObjectURL(await r.blob()), '_blank');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <Dialog title="My AD&D certificate" onClose={onClose}>
    <div className="rform addform">
      <p className="sub">The free $2,000 AD&amp;D gift certificate in your emails goes out with your side filled in and signed. The client&rsquo;s side stays blank for them.</p>
      <div className="grid2">
        <label className="fld"><span>Sponsor&rsquo;s name</span><input value={p.sponsor} onChange={e => set('sponsor', e.target.value)} /></label>
        <label className="fld"><span>Agent code</span><input value={p.code} placeholder="e.g. DPK67" onChange={e => set('code', e.target.value.toUpperCase())} /></label>
      </div>
      <p className="hint">Relationship to insured: <b>Agent</b> · Agency: <b>{AGENCY}</b>, <b>{AGENCY_PHONE}</b> · Bottom line: <b>{agentLine(p) || '…'}</b> · Date delivered: the day it&rsquo;s sent</p>
      <label className="fld"><span>Your signature <em>signs both Sponsor and Agent</em></span></label>
      <div className="seg">
        <button type="button" className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>Type it</button>
        <button type="button" className={mode === 'draw' ? 'on' : ''} onClick={() => { setMode('draw'); setP({ ...p, sig: '' }); }}>Draw it</button>
      </div>
      {mode === 'type' ? <input value={typed} onChange={e => setTyped(e.target.value)} aria-label="Name to sign" />
        : <div className="sigpad">
          <canvas ref={pad} width={900} height={220} aria-label="Draw your signature"
            onPointerDown={e => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const ctx = e.currentTarget.getContext('2d')!; const [x, y] = pos(e);
              ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x, y); }}
            onPointerMove={e => { if (!drawing.current) return; const ctx = e.currentTarget.getContext('2d')!; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); }}
            onPointerUp={e => { drawing.current = false; set('sig', cropped(e.currentTarget)); }} />
          <button type="button" className="linkish" onClick={() => { const c = pad.current; c?.getContext('2d')!.clearRect(0, 0, c.width, c.height); set('sig', ''); }}>Clear</button>
        </div>}
      <div className="sigshow">{p.sig ? <img src={p.sig} alt="Your signature" /> : <span className="muted">{mode === 'draw' ? 'Sign in the box above with your mouse or finger.' : 'Type your name.'}</span>}</div>
      {err && <p className="warnline">{err}</p>}
    </div>
    <div className="bar">
      <button className="btn" disabled={busy || !LIVE || !addReady(p)} title={!LIVE ? 'Works on the live Dispatch' : undefined} onClick={() => void preview()}>{busy ? 'Making it…' : 'See the certificate'}</button>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!addReady(p)} onClick={() => { saveState(key(agent), p); onSaved('Your AD&D certificate is set up. Standard certificates now go out filled in and signed.'); onClose(); }}>Save</button>
    </div>
  </Dialog>;
}
