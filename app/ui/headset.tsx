'use client';
// My headset (George, 2026-12-01): pick the speaker and microphone Dispatch calls use, on this computer.
import { useEffect, useState } from 'react';
import { Dialog } from './shared';
import { canPickSpeaker, listDevices, micId, setMic, setSpeaker, speakerId, testSpeaker } from '../../src/live/audioDevice';

export function HeadsetDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [dev, setDev] = useState<{ speakers: MediaDeviceInfo[]; mics: MediaDeviceInfo[]; named: boolean } | null>(null);
  const [spk, setSpk] = useState(speakerId()), [mic, setMicSel] = useState(micId());
  useEffect(() => { void listDevices().then(setDev); }, []);
  const name = (d: MediaDeviceInfo, i: number, what: string) => d.label || `${what} ${i + 1}`;
  const real = (l: MediaDeviceInfo[]) => l.filter(d => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  return <Dialog title="My headset" onClose={onClose}>
    <div className="newev">
      <p className="hint">Pick where call sound plays and which microphone the contact hears. Saved on this computer.</p>
      {!dev ? <p className="hint">Looking for your speakers and microphones…</p> : <>
        <label className="nefull"><span>Speaker (call sound and ringing)</span>
          {canPickSpeaker() ? <select value={spk} onChange={e => setSpk(e.target.value)}>
            <option value="">Computer default</option>{real(dev.speakers).map((d, i) => <option key={d.deviceId} value={d.deviceId}>{name(d, i, 'Speaker')}</option>)}</select>
            : <span className="hint">This browser can&rsquo;t pick a speaker. Use Chrome or Edge, or change your computer&rsquo;s sound output.</span>}</label>
        {canPickSpeaker() && <div><button className="btn sm" onClick={() => void testSpeaker(spk)}>Play a test beep</button></div>}
        <label className="nefull"><span>Microphone</span><select value={mic} onChange={e => setMicSel(e.target.value)}>
          <option value="">Computer default</option>{real(dev.mics).map((d, i) => <option key={d.deviceId} value={d.deviceId}>{name(d, i, 'Microphone')}</option>)}</select></label>
        {!dev.named && <p className="hint">Allow the microphone when Chrome asks, so the names show.</p>}
        <p className="hint">A call that&rsquo;s already on switches speaker right away. A new microphone starts with the next call.</p>
      </>}
      <div className="bar"><span className="muted" />
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => { setSpeaker(spk); setMic(mic); onSaved(); onClose(); }}>Save</button></div>
    </div>
  </Dialog>;
}
