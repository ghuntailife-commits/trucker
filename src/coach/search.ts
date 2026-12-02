// Search inside full transcripts (George, 2026-12-02: "find a medication they mentioned or their doctor").
// Every word typed must appear in the transcript; each hit shows a short snippet around where it was said.

export interface TranscriptHit {
  kind: 'call' | 'pres';
  id: string;
  agentId: string;
  at: number;
  phone: string;
  title: string;
  doc?: string;
  snippets: string[];
}

/** Where to keep a presentation's full transcript text (kv key; part = the presentation's id, meet:<event id>). */
export const MEET_TEXT_KEY = (agent: string) => `dispatch-meet-text-${agent}`;

const words = (q: string) => q.toLowerCase().split(/\s+/).map(w => w.replace(/^["']+|["']+$/g, '')).filter(w => w.length >= 2);

/** Up to `max` snippets (about `pad` characters each side) where the search words were said, or null when not every word is there. */
export function findInText(text: string, q: string, max = 3, pad = 90): string[] | null {
  const ws = words(q);
  if (!ws.length || !text) return null;
  const low = text.toLowerCase();
  if (!ws.every(w => low.includes(w))) return null;
  const out: string[] = [];
  let lastEnd = -1;
  for (const w of ws) {
    let i = low.indexOf(w);
    while (i >= 0 && out.length < max) {
      if (i > lastEnd) {
        const a = Math.max(0, i - pad), b = Math.min(text.length, i + w.length + pad);
        // start and end on whole words
        const s = a > 0 ? text.indexOf(' ', a) + 1 || a : 0;
        const e = b < text.length ? text.lastIndexOf(' ', b) : b;
        out.push(`${s > 0 ? '…' : ''}${text.slice(s, e > i ? e : b).replace(/\s+/g, ' ').trim()}${e < text.length ? '…' : ''}`);
        lastEnd = e > i ? e : b;
      }
      i = low.indexOf(w, i + w.length);
    }
    if (out.length >= max) break;
  }
  return out;
}

/** The search words, for highlighting them in a snippet. */
export const searchWords = words;
