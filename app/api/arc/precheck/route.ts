// Health questions panel (src/arc/precheck.ts): the client's answers -> the likely class from Spotter's guides.
// Body: { answers: HealthAnswers }. Each condition and medication is searched on its own so every one finds its rule.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { coreChunks, passagesText, retrieve, type ArcChunk } from '../../../../src/arc/kb';
import { loadArc } from '../../../../src/arc/server';
import { queryVecs } from '../../../../src/arc/vectorServer';
import { aiClient } from '../../../../src/ai/spend';
import { medsIn, medNotes } from '../../../../src/arc/meds';
import { PRECHECK_SYSTEM, blankHealth, formsList, hasAnswers, healthSearches, healthText, parsePrecheck, type HealthAnswers } from '../../../../src/arc/precheck';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const b = await req.json().catch(() => ({})) as { answers?: Partial<HealthAnswers> };
    const a: HealthAnswers = { ...blankHealth(), ...(b.answers ?? {}) };
    a.conds = (Array.isArray(a.conds) ? a.conds : []).map(String).slice(0, 30);
    a.meds = (Array.isArray(a.meds) ? a.meds : []).map(s => String(s).slice(0, 60)).slice(0, 30);
    a.details = Object.fromEntries(Object.entries(a.details ?? {}).map(([k, v]) => [k, String(v).slice(0, 300)]));
    a.other = String(a.other ?? '').slice(0, 1000);
    if (!hasAnswers(a)) return NextResponse.json({ error: 'Tap what the client told you first.' }, { status: 400 });
    const { ix } = await loadArc(db);
    const text = healthText(a);
    const meds = medNotes(medsIn(`${a.meds.join(', ')} ${a.other} ${Object.values(a.details).join(' ')}`));
    const core = coreChunks(ix);
    const found: ArcChunk[] = [];
    const add = (cs: ArcChunk[]) => { for (const c of cs) if (!core.includes(c) && !found.includes(c) && found.length < 20) found.push(c); };
    // George's rulings first, then each search
    add(ix.chunks.filter(c => /^George's ruling/.test(c.title) && healthSearches(a, '').some(s => s.split(' ').some(w => w.length > 4 && c.text.toLowerCase().includes(w.toLowerCase())))).slice(0, 4));
    if (a.lb) add(ix.chunks.filter(c => /height|weight|build/i.test(c.title)).slice(0, 4));
    const searches = healthSearches(a, meds.words);
    const qv = await queryVecs(searches);
    searches.forEach((s, i) => add(retrieve(ix, s, 4, 9000, qv[i])));
    const ai = aiClient('ARC', me.agentId);
    const msg = await ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 2000, output_config: { effort: 'low' }, system: [{ type: 'text', text: PRECHECK_SYSTEM.replace('{FORMS}', formsList()) }, { type: 'text', text: `The core underwriting sheets, in full:\n\n${passagesText(core)}`, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      messages: [{ role: 'user', content: `What the client told the agent:\n${text}\n\n${meds.lines ? `Medications named (what each one is):\n${meds.lines}\n\n` : ''}More passages from a search:\n\n${found.length ? passagesText(found, core.length + 1) : '(none matched)'}` }] });
    const raw = msg.content.filter(x => x.type === 'text').map(x => (x as { text: string }).text).join('\n');
    const all = [...core, ...found];
    const result = parsePrecheck(raw, all.length);
    if (!result) return NextResponse.json({ error: 'Spotter did not give a clear answer. Try again.' }, { status: 502 });
    const used = [...new Set(result.reasons.flatMap(r => r.sources))].sort((x, y) => x - y);
    return NextResponse.json({ ...result, sources: used.map(n => ({ n, title: all[n - 1].title, text: all[n - 1].text.slice(0, 1200) })) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
