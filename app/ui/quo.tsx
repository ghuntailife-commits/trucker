// "Text with Quo": pick a message, edit it, see exactly what goes out, then send from the agent's Quo number.
'use client';
import { loadHcPhotos } from '../../src/live/hcPhotos';
import { LIVE } from '../../src/live/supabase';
import { sendQuoText } from '../../src/live/quoClient';
import { loadState, saveState } from '../../src/app-store/store';
import { useEffect, useRef, useState } from 'react';
import { textThread } from '../../src/quo/thread';
import type { Contact } from '../../src/rules/types';
import { quoNumbers, type AgentSetting } from '../../src/team/agents';
import { textFor, renderText, textParts, fancyChars, plainText, checkText, e164, TEXT_LABEL, POS_TEXT_KEYS, type TextKey, type MyTexts } from '../../src/quo/quo';
import { Dialog, TZ, TZ_ABBR } from './shared';
import { contactTz, ZONE_IANA } from '../../src/rules/time';

const zoneAbbr = (iana: string) => iana === 'America/Phoenix' ? 'MT' : Object.entries(ZONE_IANA).find(([, z]) => z === iana)?.[0] ?? '';

const fmt = (e: string | null) => (e ? `(${e.slice(2, 5)}) ${e.slice(5, 8)}-${e.slice(8)}` : '');

export function QuoText({ c, agent, apptAt, first = 'missed', mine, onEditTexts, onClose, onSent, via = 'quo', onVia, backup }: {
  /** onSent gets picture = true when a picture went with it */
  via?: 'quo' | 'dispatch'; onVia?: (v: 'quo' | 'dispatch') => void; c: Contact; backup?: boolean; agent: AgentSetting; apptAt?: number | null; first?: TextKey | 'reply'; mine?: MyTexts; onEditTexts?: () => void; onClose: () => void; onSent: (body: string, kind: TextKey, picture?: boolean) => void;
}) {
  // times in the contact's own time zone: 2 PM on an Eastern calendar reads "1:00 PM CT" to a Central contact (George, 2026-11-28)
  const zt = contactTz(c) || TZ, za = zoneAbbr(zt) || TZ_ABBR;
  const fill = { agent: agent.name, tz: za, time: apptAt ? new Intl.DateTimeFormat('en-US', { timeZone: zt, hour: 'numeric', minute: '2-digit' }).format(apptAt) : '',
    day: apptAt ? new Intl.DateTimeFormat('en-US', { timeZone: zt, weekday: 'long' }).format(apptAt) : '',
    when: apptAt ? new Intl.DateTimeFormat('en-US', { timeZone: zt, weekday: 'long', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(apptAt) : '' };
  const keys: TextKey[] = apptAt ? ['booked', 'confirmTomorrow', 'confirmToday', 'hour', 'noShow'] : c.list === 'POS' ? POS_TEXT_KEYS : ['missed', 'noShow', 'followUp'];
  const thread = textThread(c.notes);
  // carrying on a conversation: a blank reply when they texted last (or the agent pressed Reply)
  const replying = first === 'reply' || (thread.length > 0 && !thread[thread.length - 1].mine);
  const start: TextKey = keys.includes(first as TextKey) ? first as TextKey : keys[0];
  const [kind, setKind] = useState<string>(replying ? 'reply' : start);
  const [body, setBody] = useState(() => (replying ? '' : textFor(start, c, fill, mine)));
  const chat = useRef<HTMLDivElement>(null);
  useEffect(() => { if (chat.current) chat.current.scrollTop = chat.current.scrollHeight; }, [thread.length]);
  // main or backup number (George, 2026-12-04); starts on the one being dialed
  const both = !!(c.phone?.trim() && c.backup?.trim() && c.phone.replace(/\D/g, '') !== c.backup.replace(/\D/g, ''));
  const [toBackup, setToBackup] = useState(!!backup && both);
  const to = toBackup && c.backup ? c.backup : c.phone || c.backup;
  const dsp = via === 'dispatch';
  const from = dsp ? '+10000000000' : quoNumbers(agent.quoNumber)[0] || '+10000000000';   // Dispatch picks its local number on the server     // the demo has no Quo number yet
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  // picture texts (George, 2026-11-28): only from Dispatch's numbers, when the switch is on for this agent
  const mms = dsp && !!agent.twilioMms;
  const [pic, setPic] = useState('');
  const card = useCard(agent.id, mms);
  // a Hardcards contact's own hardcard photos, one tap each (George, 2026-12-01)
  const [hcPics, setHcPics] = useState<string[]>([]);
  useEffect(() => { if (!mms || c.list !== 'Hardcards') return; let live = true; loadHcPhotos(agent.id, c.id).then(p => { if (live) setHcPics(p); }).catch(() => {}); return () => { live = false; }; }, [mms, agent.id, c.id, c.list]);
  const problem = pic && !body.trim() ? null : checkText({ from, to, content: body });
  const pick = (k: TextKey) => { setKind(k); setBody(textFor(k, c, fill, mine)); };
  const custom = mine?.custom ?? [];
  return (
    <Dialog title={dsp ? `Text ${c.first}` : `Text ${c.first} with Quo`} onClose={onClose}>
      <div className="quotext">
        <div className="qrow"><span>To</span><b>{c.first} {c.last}{both ? '' : ` · ${fmt(e164(to)) || to || 'no number'}`}</b></div>
        {both && <div className="qrow"><span>Number</span><div className="seg mini" role="group" aria-label="Which number">
          <button className={toBackup ? '' : 'on'} onClick={() => setToBackup(false)}>Main {fmt(e164(c.phone)) || c.phone}</button>
          <button className={toBackup ? 'on' : ''} onClick={() => setToBackup(true)}>Backup {fmt(e164(c.backup)) || c.backup}</button></div></div>}
        {onVia && <div className="qrow"><span>Send from</span><div className="seg mini" role="group" aria-label="Send from">
          <button className={dsp ? 'on' : ''} onClick={() => onVia('dispatch')}>Dispatch</button>
          <button className={dsp ? '' : 'on'} onClick={() => onVia('quo')}>Quo</button></div></div>}
        <div className="qrow"><span>From</span><b>{dsp ? 'Your local Dispatch number (the one they see when you call)' : agent.quoNumber ? fmt(e164(quoNumbers(agent.quoNumber)[0])) : `${agent.name}'s Quo number`}</b></div>
        {thread.length > 0 && <div className="tthread" ref={chat} aria-label={`Texts with ${c.first}`}>
          {thread.map((m, i) => <div key={i} className={`tmsg ${m.mine ? 'me' : 'them'}`}>{(i === 0 || thread[i - 1].day !== m.day) && <small>{m.day}</small>}<span>{m.text}</span></div>)}
        </div>}
        <div className="chips">{thread.length > 0 && <button className={kind === 'reply' ? 'on' : ''} onClick={() => { setKind('reply'); setBody(''); }}>Reply</button>}{keys.map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => pick(k)}>{TEXT_LABEL[k]}</button>)}
          {custom.map(t => <button key={t.id} className={kind === t.id ? 'on' : ''} onClick={() => { setKind(t.id); setBody(renderText(t.body, c, fill)); }}>{t.name}</button>)}
          {onEditTexts && <button className="linkish" onClick={onEditTexts}>Edit my texts</button>}</div>
        <textarea rows={4} autoFocus={kind === 'reply'} placeholder={kind === 'reply' ? `Write to ${c.first}…` : undefined} value={body} onChange={e => setBody(e.target.value)} aria-label="Text message" />
        {mms && <PicturePick pic={pic} card={card.img} onPick={setPic} onSaveCard={card.save} extra={hcPics} />}
        <div className="qmeta">{pic ? <span className="tcost">{body.length} characters · <b>picture text</b> (about 3¢)</span> : <TextCost text={body} onFix={setBody} />}{problem && body.trim() && <span className="warnline">{problem}</span>}</div>
        {kind !== 'reply' && <><div className="eyebrow">What {c.first} will see</div>
        <div className="bubble">{pic && <img className="mmsimg" src={pic} alt="Picture" />}{body}</div></>}
        <p className="hint">{LIVE ? <>Sends from your {dsp ? 'local Dispatch' : 'Quo'} number. Their reply shows up in {c.first}&rsquo;s notes.</> : <>Demo: nothing is sent. At go-live this goes out from your Quo number, and their reply shows up in {c.first}&rsquo;s notes.</>}</p>
        {err && <p className="warnline">{err}</p>}
      </div>
      <div className="bar">
        <button className="btn" onClick={onClose}>{thread.length ? 'Close' : 'Cancel'}</button>
        <button className="btn primary" disabled={!!problem || sending || (!body.trim() && !pic)} onClick={async () => {
          const sent = () => { onSent(body.trim(), (kind === 'reply' ? 'followUp' : kind) as TextKey, !!pic); setBody(''); setKind('reply'); setPic(''); };
          if (!LIVE) { sent(); return; }
          setSending(true); setErr('');
          const e = await sendQuoText(to, body.trim(), via, pic || undefined);
          setSending(false);
          if (e) setErr(e); else sent();   // stays open, like a texting app
        }}>{sending ? 'Sending…' : dsp ? 'Send text' : 'Send with Quo'}</button>
      </div>
    </Dialog>
  );
}

/** "1 text" or "Costs as 2 texts", and what makes it cost more (George, 2026-11-28: keep texts cheap). */
export function TextCost({ text, onFix }: { text: string; onFix?: (t: string) => void }) {
  const n = textParts(text);
  const fancy = fancyChars(text);
  const fixed = plainText(text);
  const helps = fixed !== text && textParts(fixed) < n;
  return <span className={`tcost ${n > 1 ? 'more' : ''}`}>
    {text.length} characters · {n > 1 ? <b>costs as {n} texts</b> : '1 text'}
    {n > 1 && fancy.length > 0 && <> · <span title="These characters shrink a text from 160 to 70 characters">because of {fancy.slice(0, 4).join(' ')}</span></>}
    {n > 1 && !fancy.length && <> · keep it under 160 characters for 1 text</>}
    {helps && onFix && <> <button className="linkish" onClick={() => onFix(fixed)}>Make it {textParts(fixed) === 1 ? '1 text' : `${textParts(fixed)} texts`}</button></>}
  </span>;
}

// ---------- picture texts ----------
const cardKey = (agent: string) => `dispatch-card-${agent}`;

/** The agent's saved picture (their business card), kept with their own data. */
export function useCard(agent: string, on: boolean, rev = 0) {
  const [img, setImg] = useState('');
  useEffect(() => {
    if (!on) return;
    let live = true;
    loadState<{ img: string }>(cardKey(agent)).then(v => { if (live) setImg(v?.img ?? ''); }).catch(() => {});
    return () => { live = false; };
  }, [agent, on, rev]);
  return { img, save: (v: string) => { setImg(v); saveState(cardKey(agent), { img: v }); } };
}

/** Shrinks a picked picture to a JPEG small enough for every phone company (under about 450 KB). */
export async function textPicture(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const im = new Image();
    await new Promise<void>((res, rej) => { im.onload = () => res(); im.onerror = () => rej(new Error('That file is not a picture.')); im.src = url; });
    for (const max of [1400, 1100, 800, 600]) {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
      const g = cv.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);   // a see-through PNG gets a white background
      g.drawImage(im, 0, 0, cv.width, cv.height);
      for (const q of [0.88, 0.78, 0.68]) {
        const d = cv.toDataURL('image/jpeg', q);
        if (d.length * 0.75 < 450_000) return d;
      }
    }
    throw new Error('That picture is too big to text, even shrunk.');
  } finally { URL.revokeObjectURL(url); }
}

export function PicturePick({ pic, card, onPick, onSaveCard, extra = [] }: { pic: string; card: string; onPick: (v: string) => void; onSaveCard: (v: string) => void; extra?: string[] }) {
  const [err, setErr] = useState('');
  const choose = async (f: File | undefined, asCard: boolean) => {
    if (!f) return;
    setErr('');
    try { const d = await textPicture(f); onPick(d); if (asCard) onSaveCard(d); } catch (e) { setErr((e as Error).message); }
  };
  return <div className="qrow mmsrow"><span>Picture</span><div className="mmspick">
    {pic ? <><img className="mmsthumb" src={pic} alt="" /><button className="linkish" onClick={() => onPick('')}>Remove</button>
      {pic !== card && !extra.includes(pic) && <button className="linkish" onClick={() => onSaveCard(pic)}>Keep as my card</button>}</>
      : <>{extra.map((x, i) => <button key={i} className="btn sm" onClick={() => onPick(x)}><img className="mmsthumb sm" src={x} alt="" /> Hardcard{extra.length > 1 ? ` ${i + 1}` : ''}</button>)}
        {card && <button className="btn sm" onClick={() => onPick(card)}><img className="mmsthumb sm" src={card} alt="" /> Add my card</button>}
        <label className="btn sm">{card ? 'Other picture…' : 'Add a picture…'}<input type="file" accept="image/*" hidden onChange={e => { void choose(e.target.files?.[0], !card); e.target.value = ''; }} /></label>
        {!card && <small className="muted">The first picture you add is kept as your card.</small>}</>}
    {err && <span className="warnline">{err}</span>}
  </div></div>;
}
