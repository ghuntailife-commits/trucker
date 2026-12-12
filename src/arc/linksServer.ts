// Reads links for Spotter on the server (see src/arc/links.ts).
import { adminDb } from '../live/server';
import { ARC_KEY } from './kb';
import { htmlText, linkId, officeText, tidy, zoomClipId, zoomText, type LinkDone, type LinkItem } from './links';

type Db = ReturnType<typeof adminDb>;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Dispatch Spotter)' };

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).map((p, i) => `Page ${i + 1}:\n${String(p).trim()}`).filter(p => p.length > 10).join('\n\n');
}

/** The text behind one link, or why there is none. */
export async function readLink(url: string): Promise<{ text: string; kind: string } | { why: string }> {
  const clip = zoomClipId(url);
  if (clip) {
    const r = await fetch(`https://zoomclips.zoom.us/nws/marvel/2.0/clips/share/${clip}/transcript?pageType=web`, { headers: UA });
    const j = await r.json().catch(() => null) as { result?: { dataList?: { startTime?: string; text?: string }[] } } | null;
    const list = j?.result?.dataList ?? [];
    return list.length ? { text: zoomText(list), kind: 'Zoom clip transcript' } : { why: `Zoom gave no transcript (${r.status})` };
  }
  const r = await fetch(url, { headers: UA, redirect: 'follow' });
  if (!r.ok) return { why: `the link answered ${r.status}` };
  const type = (r.headers.get('content-type') ?? '').toLowerCase(), path = new URL(r.url || url).pathname.toLowerCase();
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > 60 * 1024 * 1024) return { why: 'the file is over 60 MB' };
  if (type.includes('pdf') || path.endsWith('.pdf')) {
    const t = await pdfText(bytes);
    return t.replace(/Page \d+:\s*/g, '').trim().length > 15 ? { text: t, kind: 'PDF' } : { why: 'the PDF is a scan with no text in it' };
  }
  if (/\.(pptx|docx)$/.test(path) || type.includes('officedocument')) return { text: officeText(bytes), kind: path.endsWith('.docx') ? 'Word document' : 'PowerPoint' };
  if (type.startsWith('text/plain') || /\.(txt|md|csv)$/.test(path)) return { text: new TextDecoder().decode(bytes), kind: 'Text file' };
  if (type.includes('html')) return { text: htmlText(new TextDecoder().decode(bytes)), kind: 'Web page' };
  return { why: `Spotter can't read this kind of file (${type || path.split('.').pop()})` };
}

/** Reads the links in order until time runs out; each becomes source 'w:<id>'. */
export async function addLinks(db: Db, items: LinkItem[], by: string, ms = 240_000): Promise<{ done: LinkDone[]; left: LinkItem[] }> {
  const start = Date.now(), done: LinkDone[] = [];
  let i = 0;
  for (; i < items.length && Date.now() - start < ms; i++) {
    const it = items[i];
    try {
      const got = await readLink(it.url);
      if ('why' in got) { done.push({ url: it.url, title: it.title, ok: false, why: got.why }); continue; }
      const text = tidy(got.text);
      if (text.length < 15) { done.push({ url: it.url, title: it.title, ok: false, why: 'no readable text' }); continue; }
      const id = linkId(it.url);
      const title = `${it.title}${it.from ? ` (${it.from})` : ''}`;
      const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: `w:${id}`, owner: 'shared',
        value: { id, title, from: it.from ?? '', text: text.slice(0, 400_000), url: it.url, kind: got.kind, at: Date.now(), by }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      done.push({ url: it.url, title, ok: true, chars: text.length });
    } catch (e) { done.push({ url: it.url, title: it.title, ok: false, why: (e as Error).message.slice(0, 200) }); }
  }
  if (done.some(d => d.ok)) {
    const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
    await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  }
  return { done, left: items.slice(i) };
}
