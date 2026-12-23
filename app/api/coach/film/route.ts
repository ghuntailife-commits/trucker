// Game film for one presentation (George, 2026-12-02). Body: { agent, id, action?: 'load' | 'redo' | 'note', i?, text? }.
// load: the saved film, or Claude marks the moments now from the full transcript (once; kept in kv
// dispatch-meet-film-<agent>, part = the presentation id). Also looks for the Meet recording in the agent's Drive and
// returns a link that plays it. note: adds a manager note on moment i. An agent sees only their own; the admin anyone's.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling, mayActFor } from '../../../../src/live/server';
import { PRES_TYPE, docStart } from '../../../../src/meet/present';
import { MEET_TEXT_KEY } from '../../../../src/coach/search';
import { FILM_PROMPT, FILM_TOOL, carryFilmNotes, pickRecording, readFilm, stageSpans, type Film } from '../../../../src/coach/film';
import { googleToken, videoLink } from '../../../../src/coach/filmServer';
import { aiClient } from '../../../../src/ai/spend';
import { knowledgeBlock } from '../../../../src/coach/knowledgeServer';
import { paceByStage, paceOf, spanSecs } from '../../../../src/coach/pace';

export const maxDuration = 120;
const FILM_KEY = (agent: string) => `dispatch-meet-film-${agent}`;
const HOUR = 3_600_000;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, id, action = 'load', i, text: noteText, madeAt } = await req.json() as { agent: string; id: string; action?: 'load' | 'redo' | 'note'; i?: number; text?: string; madeAt?: number };
    if (!(await mayActFor(db, me, agent))) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    const { data: row } = await db.from('quo_events').select('id,at,payload').eq('id', id).eq('agent_id', agent).eq('type', PRES_TYPE).maybeSingle();
    if (!row) return NextResponse.json({ error: 'That presentation is gone.' }, { status: 404 });
    const at = Date.parse(row.at), title = String((row.payload as { title?: string } | null)?.title ?? '');
    const { data: saved, error: readError } = await db.from('kv').select('value,updated_at').eq('key', FILM_KEY(agent)).eq('part', id).maybeSingle();
    if (readError) throw readError;
    let film = (saved?.value as Film | undefined) ?? null;
    let revision = saved?.updated_at;
    const save = async (value: Film) => {
      const key = FILM_KEY(agent), updated_at = new Date(Math.max(Date.now(), revision ? Date.parse(revision) + 1 : 0)).toISOString();
      const q = revision ? db.from('kv').update({ value, updated_at }).eq('key', key).eq('part', id).eq('updated_at', revision)
        : db.from('kv').insert({ key, part: id, owner: agent, value, updated_at });
      const { data, error } = await q.select('updated_at').maybeSingle();
      if (error || !data) throw new Error('Film could not be saved. Reload before retrying to protect existing notes.');
      revision = data.updated_at;
    };

    if (action === 'note') {
      const t = String(noteText ?? '').trim().slice(0, 1000);
      if (!film || !t || !Number.isInteger(i) || !film.moments[i!]) return NextResponse.json({ error: 'Pick a moment and write a note.' }, { status: 400 });
      if (madeAt !== film.madeAt) return NextResponse.json({ error: 'The moments changed. Reload and select the right moment.' }, { status: 409 });
      const by = me.agentId;   // shown by name on the page
      film.notes = { ...(film.notes ?? {}), [i!]: [...(film.notes?.[i!] ?? []), { by, at: Date.now(), text: t }] };
      await save(film);
      return NextResponse.json({ film });
    }

    if (!film || action === 'redo') {
      const { data: tRow } = await db.from('kv').select('value').eq('key', MEET_TEXT_KEY(agent)).eq('part', id).maybeSingle();
      const text = String((tRow?.value as { t?: string } | undefined)?.t ?? '');
      if (text.length < 500) return NextResponse.json({ error: 'The full transcript of this presentation isn’t in Dispatch yet. Click Check now on the Presentations tab, then try again.' });
      if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
      const msg = await aiClient('Coaching', agent).messages.create({ model: 'claude-sonnet-5-5', max_tokens: 8000, output_config: { effort: 'medium' },
        system: `${FILM_PROMPT}\n\n# ${await knowledgeBlock(db)}`, tools: [FILM_TOOL], tool_choice: { type: 'auto' },
        messages: [{ role: 'user', content: `Presentation: ${title || '(no title)'}\n\n<transcript>\n${text.slice(0, 150_000)}\n</transcript>\n\nSave the moments with the save_film tool.` }] });
      const read = readFilm((msg.content.find(b => b.type === 'tool_use') as { input: unknown } | undefined)?.input, text);
      if (!read) return NextResponse.json({ error: 'Claude couldn’t mark the moments. Try again.' }, { status: 502 });
      film = carryFilmNotes(film, read);
      await save(film);
    }

    // the recording: looked for once, again each hour while none is found (Meet takes a while to save one)
    if (film.rec === undefined || (film.rec === null && Date.now() - (film.lookedAt ?? 0) > HOUR && Date.now() - at < 30 * 24 * HOUR)) {
      const token = await googleToken(db, agent).catch(() => null);
      if (token) {
        const iso = (t: number) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
        const q = new URLSearchParams({ q: `mimeType contains 'video/' and trashed = false and createdTime > '${iso(at - 2 * HOUR)}' and createdTime < '${iso(at + 12 * HOUR)}'`,
          fields: 'files(id,name,createdTime,mimeType)', pageSize: '50', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true' });
        const r = await fetch(`https://www.googleapis.com/drive/v3/files?${q}`, { headers: { Authorization: `Bearer ${token}` } });
        if (r.ok) {
          const files = ((await r.json()) as { files?: { id: string; name: string; createdTime?: string; mimeType?: string }[] }).files ?? [];
          film.rec = pickRecording(files, at, title, docStart);
          film.lookedAt = Date.now();
          await save(film);
        }
      }
    }
    // talking speed (George, 2026-12-03): from the transcript, with the pace in each part of the deck
    const { data: tx } = await db.from('kv').select('value').eq('key', MEET_TEXT_KEY(agent)).eq('part', id).maybeSingle();
    const { data: person } = await db.from('people').select('name').eq('agent_id', agent).maybeSingle();
    const p = paceOf(String((tx?.value as { t?: string } | undefined)?.t ?? ''), person?.name ?? agent);
    const pace = p ? { ...p, stages: paceByStage(p, spanSecs(stageSpans(film), film.seconds)) } : null;
    return NextResponse.json({ film, pace, video: film.rec ? videoLink(agent, film.rec.f) : null });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
