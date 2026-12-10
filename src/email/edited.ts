// The agent's own edits to an email, typed straight into the preview (George, 2026-12-10: "the body is locked in
// place"). The preview shows the signature pictures from the web; the sent email carries them inline (cid:), so the
// edited HTML is mapped back before it goes out, and anything that could run code is taken out.

/** Preview HTML -> the HTML that is sent: picture links back to the inline attachments, nothing that runs. */
export function editedForSend(html: string, photo: string | undefined): string {
  let h = html;
  if (photo) h = h.split(photo).join('cid:sigphoto');
  h = h.replace(/(["'])(?:https?:\/\/[^"']*)?\/email\/logo\.png\1/g, '$1cid:siglogo$1');
  return cleanEdited(h);
}

/** Takes out scripts, frames, event handlers and javascript: links. */
export function cleanEdited(html: string): string {
  return html
    .replace(/<(script|iframe|object|embed|form)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|iframe|object|embed|form|meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2')
    .replace(/\scontenteditable\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

/** The largest edited email the server takes (the signature photo travels as an attachment, not in here). */
export const MAX_EDITED_HTML = 300_000;
