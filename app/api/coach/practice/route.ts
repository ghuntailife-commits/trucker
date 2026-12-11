// Practice with a client (George, 2026-12-02). Body: { agent, scenario, name, turns: { who: 'agent' | 'client', text }[], debrief? }.
// Returns { reply } (the client's next line) or { debrief }.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { DEBRIEF_PROMPT, SCENARIOS, clientPrompt } from '../../../../src/coach/practice';
import { knowledgeBlock } from '../../../../src/coach/knowledgeServer';
import { rebuttalsFor, type Playbook } from '../../../../src/quo/playbook';
import { aiClient } from '../../../../src/ai/spend';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { scenario, name, turns, debrief } = await req.json() as { scenario: string; name?: string; turns: { who: 'agent' | 'client'; text: string }[]; debrief?: boolean };
    const s = SCENARIOS.find(x => x.id === scenario);
    if (!s) return NextResponse.json({ error: 'Pick a practice scenario.' }, { status: 400 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const t = (turns ?? []).slice(-30).map(x => ({ who: x.who === 'client' ? 'client' as const : 'agent' as const, text: String(x.text ?? '').slice(0, 1500) })).filter(x => x.text.trim());
    const client = aiClient('Coaching', me.agentId);
    const who = String(name ?? 'Dale').slice(0, 20);

    if (debrief) {
      const [{ data: pbRow }, { data: tRow }] = await Promise.all([
        db.from('kv').select('value').eq('key', 'dispatch-team-playbook').eq('part', 'all').maybeSingle(),
        db.from('kv').select('value').eq('key', 'dispatch-team-teach').eq('part', 'all').maybeSingle()]);
      const pb = pbRow?.value as Playbook | undefined;
      const teach = ((tRow?.value as { items?: { title: string; text: string }[] } | undefined)?.items ?? []).map(i => `## ${i.title}\n${i.text.slice(0, 4000)}`).join('\n\n').slice(0, 20_000);
      const best = pb ? pb.objections.slice(0, 8).map(o => `${o.label}: ${rebuttalsFor(pb, o.label).slice(0, 2).map(r => `"${r.line}"`).join(' / ')}`).join('\n') : '';
      const r = await client.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 1200, output_config: { effort: 'low' },
        system: `${DEBRIEF_PROMPT}\n\n# ${await knowledgeBlock(db)}\n\n# George's teachings\n${teach || '(none)'}\n\n# Team best answers\n${best || '(none yet)'}`,
        messages: [{ role: 'user', content: `Scenario: ${s.label}\n\n${t.map(x => `${x.who === 'agent' ? 'Agent' : who}: ${x.text}`).join('\n')}` }] });
      return NextResponse.json({ debrief: r.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim() });
    }

    // the client speaks: Claude's turns are the client's lines; the agent's are the user's
    const msgs: { role: 'user' | 'assistant'; content: string }[] = [];
    for (const x of t) {
      const role = x.who === 'agent' ? 'user' as const : 'assistant' as const;
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += `\n${x.text}`; else msgs.push({ role, content: x.text });
    }
    if (!msgs.length || msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: '(The agent is on the call and waiting for you.)' });
    if (msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: '(The agent is quiet, waiting for you to go on.)' });
    const r = await client.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 300, output_config: { effort: 'low' }, system: clientPrompt(s, who), messages: msgs });
    return NextResponse.json({ reply: r.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join(' ').trim() });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
