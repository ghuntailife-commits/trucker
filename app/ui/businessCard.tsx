'use client';
// My business card (George, 2026-12-01): one place to upload the agent's card, then add it to texts
// (picture texts) and attach it to follow-up emails with one tick. Kept with the agent's own data (kv dispatch-card-<agent>).
import { useEffect, useState } from 'react';
import { Dialog } from './shared';
import { textPicture, useCard } from './quo';

export function BusinessCardDialog({ agent, mms, onClose }: { agent: string; mms: boolean; onClose: () => void }) {
  const card = useCard(agent, true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr(''); setBusy(true);
    try { card.save(await textPicture(f)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <Dialog title="My business card" onClose={onClose}>
    <div className="rform bcard">
      <p className="sub">Upload your card once. Then add it to any text with one tap, or attach it to your follow-up emails.</p>
      <div className={`bcardbox${card.img ? '' : ' empty'}`}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
        onDrop={e => { e.preventDefault(); void pick(e.dataTransfer.files?.[0]); }}>
        {card.img ? <img src={card.img} alt="Your business card" /> : <span>{busy ? 'Getting it ready…' : 'Drop a picture of your card here'}</span>}
      </div>
      {err && <p className="warnline">{err}</p>}
      <div className="bar">
        <label className="btn">{card.img ? 'Replace…' : 'Upload card…'}<input type="file" accept="image/*" hidden onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {card.img && <a className="btn" href={card.img} download="business-card.jpg">Download</a>}
        {card.img && <button className="btn" onClick={() => { if (window.confirm('Remove your business card from Dispatch?')) card.save(''); }}>Remove</button>}
        <span className="grow" />
        <button className="btn primary" onClick={onClose}>Done</button>
      </div>
      <p className="hint">A JPG or PNG works best (a photo or a screenshot of the card). It&rsquo;s shrunk so every phone can receive it.</p>
      {!mms && <p className="hint">To add it to texts, ask George to turn on Picture texts for you in Settings &gt; Calling &amp; texting. Emails work right away.</p>}
    </div>
  </Dialog>;
}

const PREF = 'dispatch-card-email';
/** The "attach my business card" tick for follow-up emails; remembered in this browser. */
export function useEmailCard(agent: string, rev = 0) {
  const card = useCard(agent, true, rev);
  const [on, setOn0] = useState(true);
  useEffect(() => { try { setOn0(localStorage.getItem(PREF) !== '0'); } catch { /* */ } }, []);
  const setOn = (v: boolean) => { setOn0(v); try { localStorage.setItem(PREF, v ? '1' : '0'); } catch { /* */ } };
  return { card: card.img, attach: !!card.img && on, on, setOn };
}

export function EmailCardCheck({ c, onSetUp }: { c: ReturnType<typeof useEmailCard>; onSetUp: () => void }) {
  return c.card
    ? <label className="chk"><input type="checkbox" checked={c.on} onChange={e => c.setOn(e.target.checked)} /> Attach my business card <img className="mmsthumb sm" src={c.card} alt="" /></label>
    : <p className="hint"><button type="button" className="linkish" onClick={onSetUp}>Upload your business card</button> to attach it to emails.</p>;
}
