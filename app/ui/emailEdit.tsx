// The email preview you can type in (George, 2026-12-10). Until it is edited, it follows the form; after an edit it
// keeps your words, and "Start over" brings back the version built from the form.
'use client';
import { useEffect, useRef, useState } from 'react';
import { editedForSend } from '../../src/email/edited';

export function useEditableEmail(preview: string, photo: string | undefined) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [edited, setEdited] = useState(false);
  const [stale, setStale] = useState(false);   // the form changed after the preview was edited
  const editedRef = useRef(false);
  const write = (html: string) => {
    const d = frame.current?.contentDocument; if (!d) return;
    d.open(); d.write(`<!doctype html><body style="margin:16px;background:#fff">${html}</body>`); d.close();
    d.designMode = 'on';
    const mark = () => { if (!editedRef.current) { editedRef.current = true; setEdited(true); } };
    d.addEventListener('input', mark);
  };
  useEffect(() => { if (editedRef.current) { setStale(true); return; } write(preview); }, [preview]); // eslint-disable-line react-hooks/exhaustive-deps
  const reset = () => { editedRef.current = false; setEdited(false); setStale(false); write(preview); };
  /** The edited HTML to send, or undefined when the preview wasn't touched. */
  const html = (): string | undefined => {
    if (!editedRef.current) return undefined;
    const b = frame.current?.contentDocument?.body; return b ? editedForSend(b.innerHTML, photo) : undefined;
  };
  const note = <span className="editnote">{edited
    ? <>Edited by you{stale ? ' (form changes since then are not in it)' : ''} · <button type="button" className="linkish" onClick={reset}>Start over from the form</button></>
    : 'Click in the preview to change any of the wording.'}</span>;
  return { frame, edited, html, note };
}
