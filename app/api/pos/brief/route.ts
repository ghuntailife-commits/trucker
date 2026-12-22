// AI policy brief for a POS household (src/pos/brief.ts). Body: { facts, codes }. Spotter's sources are searched for
// the codes and for POS / adding coverage / ADB match, then Claude writes the brief from them.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { loadArc } from '../../../../src/arc/server';
import { passagesText, retrieve, type ArcChunk } from '../../../../src/arc/kb';
import { aiClient } from '../../../../src/ai/spend';
import { POS_BRIEF_SYSTEM, parsePosBrief } from '../../../../src/pos/brief';
import { dictionaryLines, explainCode } from '../../../../src/ail/dictionary';

export const maxDuration = 90;
const shownTitle = (t: string) => t.replace(/^George's /i, 'Dispatch ').replace(/\bGeorge\b/g, 'Dispatch');

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const b = await req.json() as { facts?: string; codes?: string[] };
    const facts = String(b.facts ?? '').slice(0, 14_000);
    const codes = (Array.isArray(b.codes) ? b.codes : []).map(x => String(x).slice(0, 30)).slice(0, 40);
    if (facts.length < 20) return NextResponse.json({ error: 'No policy to read.' }, { status: 400 });
    const { ix, docs } = await loadArc(db);
    if (!docs.length) return NextResponse.json({ error: 'Spotter has no sources yet.' }, { status: 409 });
    // several searches: the codes in small groups, then the POS call itself
    const qs = [
      'POS existing policyholder review call add coverage increase policy referrals',
      'ADB match accidental death benefit match presentation',
      'policy codes rated table rating permanent table POL MD DLR requirements',
      ...Array.from({ length: Math.ceil(codes.length / 6) }, (_, i) => `${codes.slice(i * 6, i * 6 + 6).join(' ')} meaning policy code`),
    ];
    const seen = new Set<ArcChunk>(); const picked: ArcChunk[] = [];
    let chars = 0;
    for (const q of qs) for (const ch of retrieve(ix, q, 6, 9000)) {
      if (seen.has(ch) || chars + ch.text.length > 30_000) continue;
      seen.add(ch); picked.push(ch); chars += ch.text.length;
    }
    // AIL dictionary (src/ail): codes it knows are explained from AIL's list, not by Claude (George, 2026-12-22)
    const dict = dictionaryLines(codes);
    const ai = aiClient('Call brief', me.agentId);
    const r = await ai.messages.create({
      model: 'claude-sonnet-5-5', max_tokens: 1800, output_config: { effort: 'low' }, system: POS_BRIEF_SYSTEM,
      messages: [{ role: 'user', content: `Passages:\n\n${passagesText(picked.map(c => ({ ...c, title: shownTitle(c.title) })))}\n\n---\nThe household's policies:\n${facts}\n\nCodes seen: ${codes.join(', ')}${dict.length ? `\n\nAIL dictionary meanings (from AIL's plan abbreviation list; use these exactly for these codes, never another meaning; a line marked NOT an exact match is only a related code):\n${dict.join('\n')}` : ''}` }],
    });
    const text = r.content.filter(x => x.type === 'text').map(x => (x as { text: string }).text).join('\n');
    const brief = parsePosBrief(text);
    // the dictionary's own meaning wins for any code it knows exactly; codes Claude skipped are added
    const known = new Map(codes.map(c => [c.toUpperCase(), explainCode(c)] as const).filter(([, x]) => x && x.status !== 'family' && x.status !== 'ocr' && x.status !== 'needs_review'));
    brief.codes = brief.codes.map(c => { const x = known.get(c.code.toUpperCase()); return x ? { code: c.code, meaning: `${x.meaning} (${x.cite})` } : c; });
    for (const [c, x] of known) if (x && !brief.codes.some(b => b.code.toUpperCase() === c)) brief.codes.unshift({ code: c, meaning: `${x.meaning} (${x.cite})` });
    const cited = new Set([...text.matchAll(/\[(\d+)\]/g)].map(m => +m[1]));
    const sources = picked.map((c, i) => ({ n: i + 1, title: shownTitle(c.title) })).filter(s => cited.has(s.n));
    return NextResponse.json({ ok: true, brief: { ...brief, sources, at: Date.now() } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
