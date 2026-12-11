// Ask your calls (George, 2026-12-02): "what medications is Adrean taking?", "did Adrean say yes to the blood pressure
// question?". Finds the contact named in the question, gathers every presentation and call transcript for them plus
// their notes, and Claude answers with quotes. An agent asks only about their own contacts; the admin about anyone's.
// Body: { agent: string | 'all', q: string, contactId?: string }. With two people of that name and no contactId, it
// returns { choices } so the agent can pick.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { transcriptText } from '../../../../src/quo/events';
import { PRES_TYPE } from '../../../../src/meet/present';
import { MEET_TEXT_KEY } from '../../../../src/coach/search';
import { ASK_SYSTEM, ASK_TOOL, contactsInQuestion, distinctPeople, readAnswer, sourcesForClaude, type AskSource } from '../../../../src/coach/ask';
import { digits10 } from '../../../../src/contacts/phones';
import { aiClient } from '../../../../src/ai/spend';
import type { Contact } from '../../../../src/rules/types';

export const maxDuration = 120;
const DAY = 86_400_000;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, q: rawQ, contactId } = await req.json() as { agent: string; q: string; contactId?: string };
    const all = agent === 'all';
    if ((all || agent !== me.agentId) && me.role !== 'admin') return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    const q = String(rawQ ?? '').trim().slice(0, 500);
    if (q.length < 4) return NextResponse.json({ error: 'Ask a question first.' }, { status: 400 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });

    // 1. the contact the question is about
    const book: { contact: Contact; agentId: string }[] = [];
    for (let from = 0; from < 20_000; from += 50) {
      const cq = db.from('kv').select('key,part,value').like('part', 'c:%').order('key').order('part').range(from, from + 49);
      const { data, error } = await (all ? cq.like('key', 'dispatch-agent-%') : cq.like('key', `dispatch-agent-${agent}%`));
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        const a = String(r.key).replace(/^dispatch-agent-/, '').replace(/-v\d+$/, '');
        if (!all && a !== agent) continue;   // dispatch-agent-george% would also match george2
        for (const c of (Array.isArray(r.value) ? r.value : []) as Contact[]) book.push({ contact: c, agentId: a });
      }
      if (!data || data.length < 50) break;
    }
    const picks = contactId ? book.filter(b => b.contact.id === contactId).map(b => ({ ...b, score: 9 })) : distinctPeople(contactsInQuestion(q, book));
    if (!picks.length) return NextResponse.json({ noContact: true });
    if (picks.length > 1) return NextResponse.json({ choices: picks.slice(0, 8).map(p => ({ id: p.contact.id, agentId: p.agentId, name: `${p.contact.first} ${p.contact.last}`.trim(),
      where: [p.contact.city, p.contact.state].filter(Boolean).join(', '), phone: p.contact.phone, tag: p.contact.tag })) });
    const { contact: c, agentId: owner } = picks[0];
    const name = `${c.first} ${c.last}`.trim();
    const phones = new Set([digits10(c.phone), digits10(c.backup)].filter(d => d.length === 10));
    const since = new Date(Date.now() - 400 * DAY).toISOString();
    const sources: AskSource[] = [];

    // 2. presentations: by the contact's number, or a Meet title with their name (instant meetings have no number)
    const { data: pres } = await db.from('quo_events').select('id,at,phone,payload').eq('agent_id', owner).eq('type', PRES_TYPE).gte('at', since).limit(2000);
    const first = c.first.trim().toLowerCase(), last = c.last.trim().toLowerCase();
    const mine = (pres ?? []).filter(p => {
      const pl = (p.payload ?? {}) as { title?: string; contactId?: string };
      if (pl.contactId === c.id || phones.has(digits10(p.phone ?? ''))) return true;
      const t = String(pl.title ?? '').toLowerCase();
      return !p.phone && first.length > 1 && t.includes(first) && (!last || t.includes(last));
    });
    if (mine.length) {
      const { data: texts } = await db.from('kv').select('part,value').eq('key', MEET_TEXT_KEY(owner)).in('part', mine.map(p => p.id));
      const byId = new Map((texts ?? []).map(t => [t.part as string, String((t.value as { t?: string })?.t ?? '')]));
      for (const p of mine) {
        const t = byId.get(p.id);
        const pl = (p.payload ?? {}) as { title?: string; doc?: string };
        if (t) sources.push({ kind: 'pres', at: Date.parse(p.at), label: pl.title || 'Presentation', text: t, doc: pl.doc || undefined });
      }
    }

    // 3. call transcripts on their numbers
    const ids: string[] = [];
    for (let from = 0; from < 40_000 && phones.size; from += 1000) {
      const { data, error } = await db.from('quo_events').select('id,phone').eq('agent_id', owner).eq('type', 'call.transcript.completed').gte('at', since).range(from, from + 999);
      if (error) break;
      for (const r of data ?? []) if (phones.has(digits10(r.phone ?? ''))) ids.push(r.id);
      if ((data ?? []).length < 1000) break;
    }
    if (ids.length) {
      const { data: calls } = await db.from('quo_events').select('id,at,payload').in('id', ids.slice(0, 40));
      for (const r of calls ?? []) { const t = transcriptText(r.payload, ''); if (t.trim()) sources.push({ kind: 'call', at: Date.parse(r.at), label: 'Phone call', text: t }); }
    }

    // 4. their notes
    if (c.notes?.trim()) sources.push({ kind: 'notes', at: 0, label: 'Contact notes', text: c.notes.split(' | ').join('\n') });
    sources.sort((a, b) => b.at - a.at);
    const who = { id: c.id, agentId: owner, name, phone: c.phone };
    const counts = { pres: sources.filter(s => s.kind === 'pres').length, calls: sources.filter(s => s.kind === 'call').length };
    if (!counts.pres && !counts.calls && !c.notes?.trim()) return NextResponse.json({ contact: who, counts, noSources: true });

    const client = aiClient('Coaching', owner);
    const msg = await client.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 3000, output_config: { effort: 'low' },
      system: ASK_SYSTEM, tools: [ASK_TOOL], tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: `The contact: ${name}${c.city || c.state ? ` (${[c.city, c.state].filter(Boolean).join(', ')})` : ''}.\n\n${sourcesForClaude(sources)}\n\nThe agent asks: ${q}` }] });
    const ans = readAnswer((msg.content.find(b => b.type === 'tool_use') as { input: unknown } | undefined)?.input);
    if (!ans) {
      const text = msg.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join(' ').trim();
      if (!text) return NextResponse.json({ error: 'Claude did not answer. Try asking again.' }, { status: 502 });
      return NextResponse.json({ contact: who, counts, answer: { answer: text, found: true, quotes: [] }, sources: [] });
    }
    const used = [...new Set(ans.quotes.map(x => x.source))];
    return NextResponse.json({ contact: who, counts, answer: ans,
      sources: used.filter(n => sources[n - 1]).map(n => { const s = sources[n - 1]; return { n, kind: s.kind, at: s.at, label: s.label, doc: s.doc }; }) });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
