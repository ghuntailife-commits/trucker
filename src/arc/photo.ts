// Photos posted to Spotter (George, 2026-12-17): a pill bottle, a medication list, a hardcard, a screenshot of an app.
// The agent's screen shrinks each one to a JPEG (app/ui/quo.tsx textPicture); here they are checked, read into words
// first (so the guides can be searched for what is in them), then sent to Claude with the question.
import type Anthropic from '@anthropic-ai/sdk';

export const MAX_PHOTOS = 3;
const MAX_BYTES = 700_000;

export type Photo = { media_type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };

/** The data URLs the screen sent, as image parts Claude can read. Anything that isn't a small picture is dropped. */
export function photosFrom(raw: unknown): Photo[] {
  if (!Array.isArray(raw)) return [];
  const out: Photo[] = [];
  for (const u of raw.slice(0, 10)) {
    if (out.length >= MAX_PHOTOS) break;
    const m = typeof u === 'string' ? u.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
    if (m && m[2].length * 0.75 <= MAX_BYTES) out.push({ media_type: m[1] as Photo['media_type'], data: m[2] });
  }
  return out;
}

export const imageParts = (ps: Photo[]) => ps.map(p => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: p.media_type, data: p.data } }));

export const READ_PHOTO = `An insurance agent sent you a photo while asking an underwriting or sales question. Write down, as plain short lines, everything in it that matters for life insurance underwriting or the sale: every medication name with its strength and directions, conditions, doctors' notes, dates, heights, weights, ages, birth dates, tobacco, and any other printed words that matter. Copy names exactly as printed. If it is a screenshot or document, sum up what it says. If the photo is unreadable or has nothing useful, say so in one line. No advice, only what you see.`;

/** What is in the photos, in words, for the guide search and the answer. */
export async function readPhotos(ai: Pick<Anthropic, 'messages'>, ps: Photo[], q: string): Promise<string> {
  if (!ps.length) return '';
  const msg = await ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 800, output_config: { effort: 'low' },
    system: READ_PHOTO, messages: [{ role: 'user', content: [...imageParts(ps), { type: 'text', text: `The agent's question: ${q}` }] }] });
  return msg.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim().slice(0, 3000);
}
