// Ask ARC (src/arc/kb.ts): any agent asks; the best passages from ARC's sources plus the team's coaching cards go to
// Claude, which answers from them and cites [n]. Body: { q, history?: [{ q, a }], about?: { agent, contactId, text }, photos?: data URLs } (about = the client the question is about:
// Dispatch's write-up of them, and their transcripts are read here). A height and weight in the question pulls the
// build chart in. Underwriting questions the guides don't answer are saved for George (src/arc/asks.ts).
import { NextResponse } from 'next/server';
import type Anthropic from '@anthropic-ai/sdk';
import { adminDb, whoIsCalling, teamSettings } from '../../../../src/live/server';
import { clientScope, mayAskAbout } from '../../../../src/arc/clientAccess';
import { findObjections } from '../../../../src/coach/rebuttals';
import { ARC_SYSTEM, FROM_LABEL, coreChunks, taughtChunks, splitNext, buildText, citedIn, parseBuild, passagesText, retrieve, type ArcChunk } from '../../../../src/arc/kb';
import { ASKS_KEY, type ArcAsk } from '../../../../src/arc/asks';
import { gatherSources } from '../../../../src/coach/askSources';
import { sourcesForClaude } from '../../../../src/coach/ask';
import type { Contact } from '../../../../src/rules/types';
import { loadArc } from '../../../../src/arc/server';
import { knowledgeBlock } from '../../../../src/coach/knowledgeServer';
import { aiClient } from '../../../../src/ai/spend';
import { medsIn, medNotes } from '../../../../src/arc/meds';
import { ARC_KEY } from '../../../../src/arc/kb';
import { bumpArc } from '../../../../src/arc/extrasServer';
import { queryVec } from '../../../../src/arc/vectorServer';
import { imageParts, photosFrom, readPhotos } from '../../../../src/arc/photo';
import { dictionaryAnswer, dictionaryContext } from '../../../../src/ail/spotter';

export const maxDuration = 120;

/** Agents see "Dispatch" where a source is George's own (George, 2026-12-17). */
/** passage text an agent sees: never names George (George, 2026-12-20) */
const shownText = (t: string) => t.replace(/George's answer:/g, 'Dispatch answer:').replace(/George says/g, 'Dispatch says').replace(/\bGeorge's\b/g, "Dispatch's").replace(/\bGeorge\b/g, 'Dispatch');
const shownTitle = (t: string) => t.replace(/^George's (ruling|rulings|answers?|correction)/i, (_m, k: string) => `Dispatch ${k.toLowerCase()}`).replace(/\s*\(from George\)/i, ' (Dispatch / our team)').replace(/^Presentation FAQ:/i, 'Dispatch presentation FAQ:');

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const { q: rawQ, history: rawH, about, photos: rawP, stream: wantStream } = await req.json() as { q: string; history?: { q: string; a: string }[]; about?: { agent: string; contactId: string; text: string }; photos?: unknown; stream?: boolean };
    const photos = photosFrom(rawP);   // up to 3 pictures posted with the question (George, 2026-12-17)
    // D9 (George, 2026-12-23): a client's calls only for whoever may ask about that agent's clients (src/arc/clientAccess.ts)
    if (about && !mayAskAbout(clientScope(me, me.role === 'manager' ? (await teamSettings(db))?.agents ?? [] : []), about.agent)) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    const q = String(rawQ ?? '').trim().slice(0, 1500);
    if (q.length < 3) return NextResponse.json({ error: 'Type a question first.' }, { status: 400 });
    // George teaches Spotter by chatting (2026-12-14): "Remember: HIV is an auto decline" is saved as his correction
    const teach = q.match(/^\s*(remember|teach|correction|rule|note to spotter)\s*[:,\-]\s*([\s\S]{5,})$/i);
    if (teach && me.role === 'admin' && !photos.length) {
      const text = teach[2].trim();
      const id = `corr-${Date.now().toString(36)}`;
      await db.from('kv').upsert({ key: ARC_KEY, part: `g:${id}`, owner: 'shared', value: { title: `George's correction: ${text.slice(0, 80)}`, text: `George says (this wins over the guides): ${text}`, at: Date.now(), by: me.agentId }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      await bumpArc(db);
      return NextResponse.json({ answer: `Got it. I'll use this from now on:\n- ${text}`, taught: id, sources: [], next: [] });
    }
    // "what does STRC10FN mean?": answered from the AIL dictionary (src/ail), with its source, no AI call (George, 2026-12-22)
    const dict = !photos.length && !about ? dictionaryAnswer(q) : null;
    if (dict) {
      const out = { answer: dict.answer, sources: dict.sources, next: dict.next, dictionary: dict.codes };
      if (wantStream) return new Response(`${JSON.stringify({ d: dict.answer })}\n${JSON.stringify({ done: true, ...out })}\n`, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
      return NextResponse.json(out);
    }
    const history = (Array.isArray(rawH) ? rawH : []).slice(-4).map(h => ({ q: String(h.q ?? '').slice(0, 1500), a: String(h.a ?? '').slice(0, 4000) }));
    // faster (George, 2026-12-19: "any way to make spotter faster?"): the sources, the client's calls and the photo
    // reading run at the same time instead of one after another
    const ai = aiClient('ARC', me.agentId);
    const arcP = loadArc(db);
    const clientP = about?.contactId ? findContact(db, about.agent, about.contactId).then(c => (c ? gatherSources(db, about.agent, c).catch(() => []) : [])) : Promise.resolve(null);
    const seenP = photos.length ? readPhotos(ai, photos, q).catch(() => '') : Promise.resolve('');
    const { ix, docs } = await arcP;
    if (!docs.length) return NextResponse.json({ error: 'Spotter has no sources yet.' }, { status: 409 });
    // follow-up questions ("what about if it was 3 years ago?") search with the earlier question too
    const build = parseBuild(q);
    let client = '';
    if (about?.contactId) {
      // what the client said on calls and presentations, newest first, up to ~24k characters
      const heard = (await clientP) ?? [];
      let room = 24_000;
      const keep = heard.filter(h => h.kind !== 'notes').filter(h => { const ok = room > 2000; room -= Math.min(h.text.length, 12_000); return ok; })
        .map(h => ({ ...h, text: h.text.slice(0, 12_000) }));
      client = `The client (what Dispatch knows):\n${String(about.text ?? '').slice(0, 8000)}${keep.length ? `\n\nTheir calls and presentations:\n${sourcesForClaude(keep)}` : ''}`;
    }
    // a photo is read into words first, so its medications and conditions pull in the right guides
    const seen = await seenP;
    // medications by any name (brand, generic, kind): src/arc/meds.ts
    const meds = medNotes(medsIn(`${history.at(-1)?.q ?? ''} ${q} ${seen} ${client.slice(0, 30_000)}`));
    const lookFor = [history.at(-1)?.q ?? '', q, seen, client ? healthWords(client) : '', build ? 'height weight build chart decline' : '', meds.words].join(' ');
    const sales = /rebut|objection|close|closing|script|say|pitch|present|spouse|think about it|afford|price|referral|no.?show|book/i.test(q);
    // underwriting questions: the core sheets go in whole (src/arc/kb.ts coreChunks), the search fills the rest
    const core = sales ? [] : coreChunks(ix);
    const cardsP = sales ? knowledgeBlock(db).catch(() => '') : Promise.resolve('');
    // a sales question nobody has a saved rebuttal for gets Spotter's own draft: written alongside the answer, used only then
    const draftP = sales ? ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 600, output_config: { effort: 'low' },
      system: 'You coach American Income Life agents. Write one strong, natural rebuttal an agent can say on the phone or on a presentation to the objection or situation described. Only the words to say, in quotes, 2 to 4 sentences, ending with a question. No preface.',
      messages: [{ role: 'user', content: q }] }).catch(() => null) : Promise.resolve(null);
    const qvec = await queryVec([history.at(-1)?.q ?? '', q, seen].join('\n').trim());
    let found = retrieve(ix, lookFor, core.length ? 24 : 14, 30_000, qvec).filter(c => !core.includes(c)).slice(0, 14);
    // sales questions always read what George taught Spotter and the team's rebuttals, first (George, 2026-12-17)
    if (sales) {
      const taught = taughtChunks(ix, lookFor);
      // the starter set for the objection the agent named (src/coach/rebuttals.ts findObjections), always in
      const labels = findObjections(q, []).slice(0, 2).map(h => `Objection library: ${h.label}`);
      const lib = ix.chunks.filter(c => labels.includes(c.title) && !taught.includes(c));
      found = [...taught, ...lib, ...found.filter(c => !taught.includes(c) && !lib.includes(c))].slice(0, taught.length + lib.length + 8);
    }
    // trial / decline questions also search the decline sheets and trial lists for the same words
    if (/trial|declin|approv|qualif|accept|standard|rated|cover/i.test(q)) {
      const extra = retrieve(ix, `${lookFor} auto decline sheet automatic trial list`, 6, 12_000).filter(c => !found.includes(c) && /declin|trial/i.test(c.title));
      found = [...found.slice(0, 12), ...extra.slice(0, 4), ...found.slice(12)].slice(0, 18) as ArcChunk[];
    }
    if (build) {
      // the whole height and weight chart, whatever the search found
      const chart = ix.chunks.filter(ch => /height|weight|build/i.test(ch.title) && !found.includes(ch));
      found = [...chart.slice(0, 8), ...found].slice(0, 18) as ArcChunk[];
    }

    const cards = await cardsP;
    // AIL plan codes named in the question: their dictionary meaning, so Claude explains them from the source
    const dictLines = dictionaryContext(`${history.at(-1)?.q ?? ''} ${q}`);
    const messages: Anthropic.MessageParam[] = [
      ...history.flatMap(h => [{ role: 'user' as const, content: h.q }, { role: 'assistant' as const, content: h.a }]),
      { role: 'user' as const, content: `${client ? `${client}\n\n` : ''}${meds.lines ? `Medications named (from Dispatch's medication list; use the guides' rules for what each one treats):\n${meds.lines}\n\n` : ''}${build ? `Build given: ${buildText(build)}\n\n` : ''}${dictLines ? `AIL plan codes in the question (from Dispatch's AIL dictionary, built from AIL's plan abbreviation list; use these meanings, do not invent others):\n${dictLines}\n\n` : ''}${core.length ? 'More passages, from a search of the other sources' : 'Passages from the sources'} (${docs.length} sources in all):\n\n${found.length ? passagesText(found, core.length + 1) : '(none matched this question)'}${cards ? `\n\nThe team's coaching cards:\n${cards}` : ''}\n\n${photos.length ? `The agent posted ${photos.length === 1 ? 'a photo' : `${photos.length} photos`} (above). What it shows, read out: ${seen || '(could not be read)'}\nUse the photo for names and numbers; the rules still come only from the passages.\n\n` : ''}The agent asks: ${q}` },
    ];
    if (photos.length) { const last = messages[messages.length - 1]; last.content = [...imageParts(photos), { type: 'text', text: last.content as string }]; }
    const system = core.length
      ? [{ type: 'text' as const, text: ARC_SYSTEM }, { type: 'text' as const, text: `The core underwriting sheets, in full (check these first for any trial or decline question):\n\n${passagesText(core)}`, cache_control: { type: 'ephemeral' as const, ttl: '1h' as const } }]
      : ARC_SYSTEM;
    const params = { model: 'claude-sonnet-5-5', max_tokens: 2500, output_config: { effort: 'medium' as const }, system, messages };
    const finish = async (raw: string): Promise<Record<string, unknown> & { status?: number }> => {
      const all = [...core, ...found];
      const notCovered = /^\s*NOT_IN_GUIDES\s*$/m.test(raw);
      const { text: answer, next } = splitNext(raw.replace(/^\s*NOT_IN_GUIDES\s*$/gm, '').trim());
      if (!answer) return { error: 'Spotter did not answer. Try asking again.', status: 502 };
      let asked: string | undefined;
      // George, 2026-12-17: when no saved rebuttal fits, agents still get Spotter's own draft, clearly marked
      let shown = answer;
      if (notCovered) {
        asked = `${me.agentId}-${Date.now().toString(36)}`;
        // a rebuttal nobody has saved yet: Spotter drafts one for George to approve or change (agents never see it)
        let draft = answer.slice(0, 3000);
        if (sales) {
          const d = await draftP;
          const t = d?.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim();
          if (t) { draft = t.slice(0, 1500); shown = `${answer}\nAPPROACH: Spotter's draft (not approved yet)\nSAY: ${draft.replace(/\n+/g, ' ')}\nWHY: No saved rebuttal fits yet. This one was written by Spotter and sent for approval.`; }
        }
        const ask: ArcAsk = { id: asked, q: about?.text ? q : q, agent: me.agentId, at: Date.now(), draft };
        await db.from('kv').upsert({ key: ASKS_KEY, part: asked, owner: 'shared', value: ask, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      }
      const cited = citedIn(answer, all.length);
      return { answer: shown, asked, next, ...(seen ? { seen } : {}), sources: cited.map(n => ({ n, title: shownTitle(all[n - 1].title), text: shownText(all[n - 1].text.slice(0, 1200)), ...(all[n - 1].from && FROM_LABEL[all[n - 1].from!] ? { kind: FROM_LABEL[all[n - 1].from!] } : {}) })) };
    };
    // the answer appears word by word as Spotter writes it, instead of all at once at the end
    if (wantStream) {
      const enc = new TextEncoder();
      return new Response(new ReadableStream({
        async start(ctl) {
          const put = (o: unknown) => ctl.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
          try {
            const st = ai.messages.stream(params);
            st.on('text', d => put({ d }));
            const fin = await st.finalMessage();
            const raw = fin.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim();
            put({ done: true, ...(await finish(raw)) });
          } catch (e) { put({ done: true, error: (e as Error).message }); }
          ctl.close();
        } }), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    const msg = await ai.messages.create(params);
    const out = await finish(msg.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim());
    return NextResponse.json(out, { status: out.status ?? 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

async function findContact(db: ReturnType<typeof adminDb>, agent: string, id: string): Promise<Contact | null> {
  for (let from = 0; ; from += 50) {
    const { data, error } = await db.from('kv').select('value').eq('key', `dispatch-agent-${agent}`).like('part', 'c:%').range(from, from + 49);
    if (error) return null;
    for (const r of data ?? []) { const c = (Array.isArray(r.value) ? r.value as Contact[] : []).find(x => x.id === id); if (c) return c; }
    if (!data || data.length < 50) return null;
  }
}

/** Health words from the client write-up, so the search also finds the guides on their conditions and medications. */
function healthWords(t: string): string {
  const m = t.match(/(health|medic|condition|diagnos|pill|takes|doctor|surgery|smok|tobacco|diabet|blood|heart|cancer|stroke|weight|height)[^\n]{0,200}/gi);
  return (m ?? []).join(' ').slice(0, 1500);
}
