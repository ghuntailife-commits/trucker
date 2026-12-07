'use client';
// Upload a presentation transcript (George, 2026-12-07: agents who present on Zoom). Pick the contact (or leave it to
// the name said on the call), the file (Zoom's .vtt transcript, or .txt / .srt captions), and Claude reads it like a
// Google Meet transcript: Coaching, the contact's notes and the follow-up emails all get it.
import { useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { LIVE, db } from '../../src/live/supabase';
import { transcriptText } from '../../src/meet/transcriptFile';
import { Dialog, TZ } from './shared';
import { ContactPick } from './presentations';

const toLocal = (t: number) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t);
  const g = (k: string) => p.find(x => x.type === k)?.value ?? ''; return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`; };
/** "2026-12-07T18:00" read in the agent's time zone */
function fromLocal(v: string): number {
  const guess = Date.parse(`${v}:00Z`);
  if (!Number.isFinite(guess)) return Date.now();
  const back = Date.parse(`${toLocal(guess)}:00Z`);
  return guess - (back - guess);
}

export function UploadTranscriptDialog({ agent, contacts, contact: start, onClose, onDone }: {
  agent: string; contacts: Contact[]; contact?: Contact | null; onClose: () => void; onDone: (msg: string) => void;
}) {
  const [contact, setContact] = useState<Contact | null>(start ?? null);
  const [picking, setPicking] = useState(!start);
  const [when, setWhen] = useState(toLocal(start?.callAt && start.callAt < Date.now() ? start.callAt : Date.now()));
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const people = useMemo(() => contacts.filter(c => c.phone).map(c => ({ id: c.id, n: `${c.first} ${c.last}`.trim(), p: c.phone })), [contacts]);
  const pick = async (f: File | undefined) => {
    setErr(''); if (!f) return;
    if (!/\.(vtt|txt|srt)$/i.test(f.name)) { setErr('Use the transcript file: .vtt from Zoom, or a .txt / .srt captions file.'); return; }
    const text = transcriptText(f.name, await f.text());
    if (text.length < 200) { setErr('That file has almost no words in it. Pick the transcript, not the chat file.'); return; }
    setFile({ name: f.name, text });
  };
  const send = async () => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/meet/upload', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, contact: contact ? { id: contact.id, n: `${contact.first} ${contact.last}`.trim(), p: contact.phone } : null, at: fromLocal(when),
          title: contact ? `${contact.first} ${contact.last}`.trim() : file.name, text: file.text, people }) });
      const j = await r.json().catch(() => ({})) as { error?: string; contactId?: string | null };
      if (!r.ok) { setErr(j.error ?? `Could not read it (${r.status}).`); return; }
      const who = contacts.find(c => c.id === j.contactId);
      onDone(who ? `Presentation with ${who.first} ${who.last} read. It's in Coaching and on their notes.` : 'Presentation read. It is in Coaching > Presentations.');
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const words = file ? file.text.split(/\s+/).length : 0;
  return <Dialog title="Add a presentation transcript" onClose={busy ? () => {} : onClose}>
    <div className="rform">
      <label className="fld"><span>Contact <em>leave empty and Claude matches the name said on the call</em></span></label>
      {contact && !picking ? <p><b>{contact.first} {contact.last}</b> · {contact.phone} <button type="button" className="linkish" onClick={() => setPicking(true)}>Change</button></p>
        : <ContactPick contacts={contacts} hint="who was it with?" onPick={c => { setContact(c); setPicking(false); }} />}
      <label className="fld"><span>When it happened</span><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>
      <label className="fld"><span>Transcript file <em>.vtt from Zoom, or .txt / .srt</em></span>
        <input type="file" accept=".vtt,.txt,.srt,text/vtt,text/plain" onChange={e => void pick(e.target.files?.[0])} /></label>
      {file && <p className="hint">{file.name}: about {words.toLocaleString('en-US')} words. &ldquo;{file.text.slice(0, 140).replace(/\n/g, ' ')}…&rdquo;</p>}
      <p className="hint">In Zoom: Recordings &amp; Transcripts, open the meeting, then download the Audio transcript (.vtt). Recording to your computer doesn&rsquo;t make a transcript; turn on Zoom&rsquo;s cloud recording with &ldquo;Create audio transcript&rdquo;.</p>
      {err && <p className="warnline">{err}</p>}
    </div>
    <div className="bar">
      <span className="muted">{busy ? 'Claude is reading the presentation… about a minute.' : !LIVE ? 'Reading works on the live Dispatch.' : ''}</span>
      <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy || !file || !LIVE} onClick={() => void send()}>Read it</button>
    </div>
  </Dialog>;
}
