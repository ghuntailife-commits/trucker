// Transcript files an agent uploads (George, 2026-12-07: agents on Zoom). Zoom's cloud transcript is a .vtt file
// (cue number, time line, "Name: words"); captions saved from a meeting are .txt; .srt is like .vtt. All become plain
// "Name: words" lines, with one speaker's lines in a row joined.
export function transcriptText(fileName: string, raw: string): string {
  const s = raw.replace(/^﻿/, '').replace(/\r/g, '');
  if (!/\.(vtt|srt)$/i.test(fileName) && !/^WEBVTT/.test(s)) return s.trim();
  const out: { who: string; t: string }[] = [];
  for (const block of s.split(/\n{2,}/)) {
    const lines = block.split('\n').map(l => l.trim()).filter(l => l && l !== 'WEBVTT' && !/^\d+$/.test(l) && !/-->/.test(l) && !/^(NOTE|STYLE)\b/.test(l));
    for (const l of lines) {
      const m = /^(?:<v ([^>]+)>)?\s*(?:([^:]{1,60}):\s)?(.*)$/.exec(l.replace(/<\/v>/g, ''))!;
      const who = (m[1] ?? m[2] ?? '').trim(), t = m[3].replace(/<[^>]+>/g, '').trim();
      if (!t) continue;
      const last = out[out.length - 1];
      if (last && (last.who === who || !who)) last.t += ` ${t}`; else out.push({ who, t });
    }
  }
  return out.map(x => (x.who ? `${x.who}: ${x.t}` : x.t)).join('\n');
}
