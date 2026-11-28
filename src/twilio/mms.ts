// Picture texts (MMS) from Dispatch texting, like the agent's business card (George, 2026-11-28). The screen shrinks
// the picture to a JPEG; the server keeps it in kv (dispatch-mms, one row per picture) and gives Twilio a link it
// can fetch that can't be guessed. Pure parts, tested in test/mms.test.ts.
import { createHash, createHmac } from 'node:crypto';

/** Carriers only promise pictures up to about 600 KB; the screen aims lower. */
export const MMS_MAX_BYTES = 600_000;
export const MMS_KEY = 'dispatch-mms';

export interface Picture { type: 'image/jpeg' | 'image/png' | 'image/gif'; b64: string }

/** A data URL from the screen as a picture Twilio can send, or why not. */
export function readPicture(dataUrl: unknown): Picture | { error: string } {
  const m = typeof dataUrl === 'string' ? dataUrl.match(/^data:(image\/(?:jpeg|png|gif));base64,([A-Za-z0-9+/=]+)$/) : null;
  if (!m) return { error: 'That picture could not be read. Choose a JPG or PNG.' };
  const bytes = Math.floor(m[2].length * 3 / 4);
  if (bytes > MMS_MAX_BYTES) return { error: 'That picture is too big to text (600 KB at most). Choose a smaller one.' };
  return { type: m[1] as Picture['type'], b64: m[2] };
}

/** The same picture always gets the same id, so a business card sent 50 times is stored once. */
export const pictureId = (p: Picture) => createHash('sha256').update(p.b64).digest('hex').slice(0, 24);
export const pictureKey = (secret: string, id: string) => createHmac('sha256', secret).update(`mms:${id}`).digest('hex').slice(0, 24);
export const pictureUrl = (base: string, secret: string, id: string) => `${base}/api/twilio/media/${id}?k=${pictureKey(secret, id)}`;
