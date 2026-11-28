// "My voicemail greeting" (George, 2026-11-28): what callers hear when the agent misses a Dispatch call. Record it
// with the headset (saved as a small WAV phones can play), type it for a voice to read, or keep the standard one.
'use client';
import { useEffect, useRef, useState } from 'react';
import { loadState, saveState } from '../../src/app-store/store';
import { Dialog } from './shared';

type Kind = 'standard' | 'recorded' | 'typed';
interface Greeting { kind: Kind; text?: string; wav?: string; v?: number }
const STANDARD = 'Sorry we missed your call. Please leave your name and a good time to call you back.';
const MAX_SECS = 60;

/** A recording from the browser, as an 8 kHz mono 16-bit WAV (what phone lines play), base64. */
async function toWav(blob: Blob): Promise<string> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const rate = 8000;
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const out = (await off.startRendering()).getChannelData(0);
  // a little louder when it was recorded quietly, never clipped
  let peak = 0; for (const x of out) peak = Math.max(peak, Math.abs(x));
  const gain = peak > 0 && peak < 0.6 ? Math.min(3, 0.85 / peak) : 1;
  const bytes = new DataView(new ArrayBuffer(44 + out.length * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) bytes.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); bytes.setUint32(4, 36 + out.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true); bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate * 2, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true); str(36, 'data'); bytes.setUint32(40, out.length * 2, true);
  for (let i = 0; i < out.length; i++) bytes.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i] * gain)) * 0x7fff, true);
  let bin = ''; const u8 = new Uint8Array(bytes.buffer);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function VoicemailDialog({ agent, name, onClose, onSaved }: { agent: string; name: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const key = `dispatch-vm-${agent}`;
  const [g, setG] = useState<Greeting | null>(null);
  const [kind, setKind] = useState<Kind>('standard');
  const [text, setText] = useState(`Hi, you've reached ${name.split(' ')[0]}. Sorry I missed your call. Please leave your name, number and a good time to call you back, and I'll get right back to you.`);
  const [wav, setWav] = useState('');
  const [rec, setRec] = useState<{ r: MediaRecorder; at: number } | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const chunks = useRef<Blob[]>([]);
  useEffect(() => {
    loadState<Greeting>(key).then(v => {
      const x = v ?? { kind: 'standard' as Kind };
      setG(x); setKind(x.kind); if (x.text) setText(x.text); if (x.wav) setWav(x.wav);
    }).catch(() => setG({ kind: 'standard' }));
  }, [key]);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => { const s = Math.round((Date.now() - rec.at) / 1000); setSecs(s); if (s >= MAX_SECS) rec.r.stop(); }, 250);
    return () => clearInterval(t);
  }, [rec]);
  const start = async () => {
    setErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        setRec(null);
        try { setWav(await toWav(new Blob(chunks.current, { type: r.mimeType }))); } catch { setErr('That recording could not be saved. Try again.'); }
      };
      r.start(); setRec({ r, at: Date.now() }); setSecs(0);
    } catch { setErr('Dispatch needs your microphone. Allow it in the browser (the icon in the address bar), then try again.'); }
  };
  const save = () => {
    const next: Greeting = kind === 'recorded' ? { kind, wav, text, v: Date.now() } : kind === 'typed' ? { kind, text: text.trim().slice(0, 400) } : { kind: 'standard', text };
    saveState(key, next);
    onSaved(kind === 'standard' ? 'Callers hear the standard greeting.' : 'Your voicemail greeting is saved. Callers hear it when you miss a Dispatch call.');
    onClose();
  };
  if (!g) return <Dialog title="My voicemail greeting" onClose={onClose}><p className="hint">Loading…</p></Dialog>;
  const ready = kind === 'standard' || (kind === 'recorded' && !!wav && !rec) || (kind === 'typed' && text.trim().length >= 10);
  return <Dialog title="My voicemail greeting" onClose={onClose}>
    <div className="vmform">
      <p className="sub">What people hear when they call your Dispatch number and you don&rsquo;t pick up, before they leave a message.</p>
      <div className="seg three" role="tablist">
        <button className={kind === 'recorded' ? 'on' : ''} onClick={() => setKind('recorded')}>Record my own</button>
        <button className={kind === 'typed' ? 'on' : ''} onClick={() => setKind('typed')}>Type it</button>
        <button className={kind === 'standard' ? 'on' : ''} onClick={() => setKind('standard')}>Standard</button>
      </div>
      {kind === 'recorded' && <div className="vmrec">
        {rec ? <>
          <button className="btn danger vmbig" onClick={() => rec.r.stop()}><span className="ringdot" /> Stop · {secs}s</button>
          <small className="muted">Up to {MAX_SECS} seconds. Speak normally into your headset.</small>
        </> : <>
          <button className="btn primary vmbig" onClick={() => void start()}>{wav ? 'Record again' : 'Start recording'}</button>
          {wav ? <audio controls src={`data:audio/wav;base64,${wav}`} className="vmplay" /> : <small className="muted">Tip: &ldquo;Hi, you&rsquo;ve reached {name.split(' ')[0]} with Globe Life. Leave your name and number and I&rsquo;ll call you right back.&rdquo;</small>}
          {wav && <small className="muted">This is how it will sound on the phone.</small>}
        </>}
      </div>}
      {kind === 'typed' && <>
        <textarea rows={4} value={text} maxLength={400} onChange={e => setText(e.target.value)} aria-label="Greeting text" />
        <small className="muted">{text.length} / 400 · read out by a natural-sounding voice</small>
      </>}
      {kind === 'standard' && <div className="bubble">{STANDARD}</div>}
      {err && <p className="warnline">{err}</p>}
    </div>
    <div className="bar">
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!ready} onClick={save}>Save</button>
    </div>
  </Dialog>;
}
