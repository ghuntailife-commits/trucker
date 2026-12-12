// Ask ARC (src/arc/kb.ts): any agent asks; the best passages from ARC's sources plus the team's coaching cards go to
// Claude, which answers from them and cites [n]. Body: { q, history?: [{ q, a }] }.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_SYSTEM, citedIn, passagesText, retrieve } from '../../../../src/arc/kb';
import { loadArc } from '../../../../src/arc/server';
import { knowledgeBlock } from '../../../../src/coach/knowledgeServer';
import { aiClient } from '../../../../src/ai/spend';

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const { q: rawQ, history: rawH } = await req.json() as { q: string; history?: { q: string; a: string }[] };
    const q = String(rawQ ?? '').trim().slice(0, 1500);
    if (q.length < 3) return NextResponse.json({ error: 'Type a question first.' }, { status: 400 });
    const history = (Array.isArray(rawH) ? rawH : []).slice(-4).map(h => ({ q: String(h.q ?? '').slice(0, 1500), a: String(h.a ?? '').slice(0, 4000) }));
    const { ix, docs } = await loadArc(db);
    if (!docs.length) return NextResponse.json({ error: 'ARC has no sources yet. George adds them from the ARCbot notebook.' }, { status: 409 });
    // follow-up questions ("what about if it was 3 years ago?") search with the earlier question too
    const found = retrieve(ix, [history.at(-1)?.q ?? '', q].join(' '));
    const sales = /rebut|objection|close|closing|script|say|pitch|present|spouse|think about it|afford|price|referral|no.?show|book/i.test(q);
    const cards = sales ? await knowledgeBlock(db).catch(() => '') : '';
    const client = aiClient('ARC', me.agentId);
    const messages = [
      ...history.flatMap(h => [{ role: 'user' as const, content: h.q }, { role: 'assistant' as const, content: h.a }]),
      { role: 'user' as const, content: `Passages from ARC's sources (${docs.length} sources in all):\n\n${found.length ? passagesText(found) : '(none matched this question)'}${cards ? `\n\nThe team's coaching cards:\n${cards}` : ''}\n\nThe agent asks: ${q}` },
    ];
    const msg = await client.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 2500, output_config: { effort: 'medium' }, system: ARC_SYSTEM, messages });
    const answer = msg.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim();
    if (!answer) return NextResponse.json({ error: 'ARC did not answer. Try asking again.' }, { status: 502 });
    const cited = citedIn(answer, found.length);
    return NextResponse.json({ answer, sources: cited.map(n => ({ n, title: found[n - 1].title, text: found[n - 1].text.slice(0, 1200) })) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
