// AIL agent resource center into Spotter (src/arc/resource.ts). Admin only. George's browser, signed in to the resource
// center, fetches each file and sends it here in three steps, so big files skip the 4.5 MB request limit:
// { action: 'sign', name } gives a one-time upload link to private storage; the browser puts the file there;
// { action: 'read', path, url, label, section } reads it, skips it if Spotter already has the same document, and keeps
// it as part 'd:r<id>' (ARCbot kind: AIL's own documents); { action: 'done' } tells every server to reload the sources.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { loadArc } from '../../../../src/arc/server';
import { containment, resourcePart, resourceText, resourceTitle, shingles, tidy } from '../../../../src/arc/resource';

export const maxDuration = 300;
const BUCKET = 'arc-resource';

// what Spotter's underwriting-kind sources (d: and g:) already say, kept while this server is warm
let known: { title: string; sh: Set<number> }[] | null = null;
async function knownDocs(db: ReturnType<typeof adminDb>) {
  if (known) return known;
  const { docs } = await loadArc(db);
  known = docs.filter(d => d.from === 'd' || d.from === 'g').map(d => ({ title: d.title, sh: shingles(d.text) }));
  return known;
}
const plain = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '');

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can change Spotter’s sources.' }, { status: 403 });
    const body = await req.json() as { action: 'sign' | 'read' | 'done'; name?: string; path?: string; url?: string; label?: string; section?: string };

    if (body.action === 'sign') {
      await db.storage.createBucket(BUCKET, { public: false }).catch(() => {});
      const ext = (String(body.name ?? '').match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? '').toLowerCase();
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? 'no upload link');
      return NextResponse.json({ path, signedUrl: data.signedUrl });
    }

    if (body.action === 'read') {
      const url = String(body.url ?? ''), path = String(body.path ?? '');
      if (!url || !path) return NextResponse.json({ error: 'url and path are needed' }, { status: 400 });
      const part = resourcePart(url), title = resourceTitle(String(body.label ?? ''), url);
      const drop = () => db.storage.from(BUCKET).remove([path]).catch(() => {});
      const { data: had } = await db.from('kv').select('part').eq('key', ARC_KEY).eq('part', part).maybeSingle();
      if (had) { await drop(); return NextResponse.json({ ok: false, title, why: 'already added' }); }
      const dl = await db.storage.from(BUCKET).download(path);
      if (dl.error || !dl.data) throw new Error(dl.error?.message ?? 'upload not found');
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      await drop();
      const name = decodeURIComponent(url.split('/').pop() ?? '');
      const got = await resourceText(name, bytes, me.agentId);
      if ('why' in got) return NextResponse.json({ ok: false, title, why: got.why });
      const text = tidy(got.text);
      if (text.replace(/\s+/g, '').length < 120) return NextResponse.json({ ok: false, title, why: 'almost no text (a blank form?)' });
      const docs = await knownDocs(db), sh = shingles(text);
      const same = docs.find(d => plain(d.title) === plain(name) || plain(d.title) === plain(title))
        ?? docs.find(d => sh.size >= 20 && containment(sh, d.sh) >= 0.6);
      if (same) return NextResponse.json({ ok: false, title, why: `Spotter already has it as “${same.title}”` });
      const full = `${title} (AIL resource center)`;
      const { error } = await db.from('kv').upsert({ key: ARC_KEY, part, owner: 'shared',
        value: { title: full, text: text.slice(0, 400_000), guide: '', url: `https://arc.impact.ailife.com${url}`, section: body.section ?? '', kind: got.kind, at: Date.now(), by: me.agentId },
        updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) throw new Error(error.message);
      docs.push({ title: full, sh });
      return NextResponse.json({ ok: true, title: full, chars: text.length, kind: got.kind });
    }

    if (body.action === 'done') {
      known = null;
      const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
      await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      const { count } = await db.from('kv').select('part', { count: 'exact', head: true }).eq('key', ARC_KEY).like('part', 'd:r%');
      return NextResponse.json({ ok: true, resourceCenter: count ?? 0 });
    }
    return NextResponse.json({ error: 'Unknown step.' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
