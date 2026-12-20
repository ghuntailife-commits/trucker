'use client';
// Profile menu > Incoming call ring (George, 2026-12-19): turn it on or off, and pick one of the chimes with a preview.
import { useEffect, useRef } from 'react';
import { Dialog } from './shared';
import { RINGTONES, startIncomingRing } from '../../src/live/ringback';

export function RingPicker({ on, tone, setOn, setTone, onClose }: { on: boolean; tone: string; setOn: (v: boolean) => void; setTone: (t: string) => void; onClose: () => void }) {
  const stop = useRef<(() => void) | null>(null);
  const play = (k: string) => { stop.current?.(); stop.current = startIncomingRing(k, 1); };
  useEffect(() => () => stop.current?.(), []);
  return <Dialog title="Incoming call ring" onClose={onClose}>
    <label className="chk"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Play a ring on this computer when a call comes in</label>
    <div className="ringpick">
      {Object.entries(RINGTONES).map(([k, t]) => <label key={k} className={`ringopt ${tone === k ? 'on' : ''}`}>
        <input type="radio" name="ringtone" checked={tone === k} onChange={() => { setTone(k); play(k); }} />
        <span>{t.name}</span>
        <button type="button" className="btn sm" onClick={e => { e.preventDefault(); play(k); }}>▶ Play</button>
      </label>)}
    </div>
    <div className="bar"><button className="btn primary" onClick={onClose}>Done</button></div>
  </Dialog>;
}
