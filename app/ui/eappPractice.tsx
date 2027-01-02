'use client';
// eApp Practice: the practice simulator, in its own frame so its styles and keys never mix with Dispatch's
// (C calls and 1-9 record results on Today).
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadEapp } from '../../src/live/eappClient';

const MIN_W = 1160, MIN_H = 640;   // it is built for a computer screen; a smaller spot shrinks it to fit

/** Loads the first time it is opened, then stays loaded (hidden), so a half-done practice sale survives a visit to another page. */
export function EappPracticePage({ on }: { on: boolean }) {
  const [opened, setOpened] = useState(on);
  useEffect(() => { if (on) setOpened(true); }, [on]);
  return opened ? <div hidden={!on}><Simulator /></div> : null;
}

function Simulator() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: MIN_W, h: MIN_H });
  const [html, setHtml] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    const r = await loadEapp();
    if ('error' in r) setErr(r.error); else setHtml(r.html);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    // a hidden page measures 0: keep the last size
    const ro = new ResizeObserver(() => { if (el.clientWidth) setSize({ w: el.clientWidth, h: el.clientHeight }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = Math.min(1, size.w / MIN_W, size.h / MIN_H);
  return (
    <div style={{ padding: '10px 16px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <span className="hint" style={{ margin: 0, marginRight: 'auto' }}>Practice only. Nothing here is sent or saved to Dispatch. Use made-up people.</span>
        {html && <button className="btn sm" onClick={() => void box.current?.requestFullscreen?.()}>Full screen</button>}
      </div>
      <div ref={box} style={{ height: 'calc(100dvh - 190px)', minHeight: 320, overflow: 'hidden', borderRadius: 10, border: '1px solid var(--line)' }}>
        {html ? <iframe title="eApp practice simulator" srcDoc={html}
          style={{ display: 'block', border: 0, width: size.w / k, height: size.h / k, transform: `scale(${k})`, transformOrigin: '0 0' }} />
          : <div className="empty" role="status">{err ? <><p>{err}</p><button className="btn sm" onClick={() => void load()}>Try again</button></> : 'Opening the simulator…'}</div>}
      </div>
    </div>
  );
}
