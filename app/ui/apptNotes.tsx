'use client';
// Notes on an appointment or callback, in the calendar's details panel (George, 2026-12-29): type one, edit it, delete it.
import { useState } from 'react';
import { MAX_NOTE, apptNotes, cleanNote, editableText } from '../../src/calendar/apptNotes';
import { NoteText } from './shared';
import css from './apptNotes.module.css';

/** What was typed and not saved yet, per contact, so picking another block doesn't lose it. */
const drafts = new Map<string, string>();
export const NOTE_BOX = 'appt-note-box';

type Save = (line: string, text: string | null) => void;

/** One note line with Edit and Delete. Lines Dispatch wrote itself show without them. */
export function NoteRow({ line, onSave }: { line: string; onSave?: Save }) {
  const [text, setText] = useState<string | null>(null);
  const m = line.match(/^(\d{1,2}\/\d{1,2}):\s*([\s\S]*)$/);
  const own = onSave ? editableText(line) : null;
  const day = m ? m[1] : '';
  if (text != null && own != null) {
    const ok = !!cleanNote(text), save = () => { if (!ok) return; if (cleanNote(text) !== own) onSave!(line, text); setText(null); };
    return <div className="hl"><span>{day}</span><div className={css.edit}>
      <textarea autoFocus rows={3} maxLength={MAX_NOTE} value={text} aria-label={`Edit note${day ? ` from ${day}` : ''}`} onChange={e => setText(e.target.value)}
        onFocus={e => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
        onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.stopPropagation(); setText(null); } }} />
      <div className={css.row}><button className="btn primary" disabled={!ok} onClick={save}>Save</button><button className="btn" onClick={() => setText(null)}>Cancel</button></div>
    </div></div>;
  }
  return <div className="hl"><span>{day}</span><div>
    <p className={css.text}><NoteText text={(own ?? (m ? m[2] : line))} /></p>
    {own != null && <div className={css.acts}><button className="linkish" aria-label={`Edit note: ${own.slice(0, 40)}`} onClick={() => setText(own)}>Edit</button>
      <button className="linkish" aria-label={`Delete note: ${own.slice(0, 40)}`} onClick={() => onSave!(line, null)}>Delete</button></div>}
  </div></div>;
}

export function ApptNotes({ id, notes, onAdd, onSave }: { id: string; notes: string; onAdd: (text: string) => void; onSave: Save }) {
  const [text, setText] = useState(drafts.get(id) ?? '');
  const put = (t: string) => { setText(t); if (t) drafts.set(id, t); else drafts.delete(id); };
  const add = () => { if (!cleanNote(text)) return; onAdd(text); put(''); };
  const list = apptNotes(notes);
  return <section className={css.box} aria-label="Notes">
    <label className="eyebrow" htmlFor={NOTE_BOX}>Notes</label>
    <textarea id={NOTE_BOX} rows={2} maxLength={MAX_NOTE} placeholder="Add a note for this appointment" value={text} onChange={e => put(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
    {!!text.trim() && <div className={css.row}><button className="btn primary" onClick={add}>Add note</button><span className="hint">or press Enter</span></div>}
    {list.map((n, i) => <NoteRow key={n.line + i} line={n.line} onSave={onSave} />)}
  </section>;
}
