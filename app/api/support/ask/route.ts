// Ask about Dispatch (George, 2026-12-20): Help & ideas answers "how do I…" questions from src/help/guide.ts.
// POST { q, page?, history? } -> { answer, found }. When the guide doesn't cover it, found=false and the screen offers a ticket.
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { GUIDE } from '../../../../src/help/guide';

export const maxDuration = 30;
const MODEL = 'claude-haiku-5-5';
const Out = z.object({ answer: z.string(), found: z.boolean() });
const SYSTEM = `You are the help desk inside Dispatch, a dialer and CRM for insurance agents. Answer the agent's question about how to use Dispatch using ONLY the guide below.
Write short, friendly steps in plain English (numbered when there are steps), at most about 120 words. Name buttons exactly as the guide does.
If the guide does not cover it, or it sounds like a bug (something broken, an error, data missing), set found to false and say briefly that you'll pass it to the admin as a ticket; give any general tip from the guide's "When something is wrong" section.
Never invent features. Never name team members.

${GUIDE}`;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const b = await req.json().catch(() => ({})) as { q?: string; page?: string; history?: { q: string; a: string }[] };
    const q = String(b.q ?? '').trim().slice(0, 1000);
    if (!q) return NextResponse.json({ error: 'Type a question.' }, { status: 400 });
    const hist = (Array.isArray(b.history) ? b.history : []).slice(-3).flatMap(h => [{ role: 'user' as const, content: String(h.q).slice(0, 800) }, { role: 'assistant' as const, content: String(h.a).slice(0, 1500) }]);
    const res = await new Anthropic().messages.parse({
      model: MODEL, max_tokens: 700,
      output_config: { effort: 'low', format: zodOutputFormat(Out) },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [...hist, { role: 'user', content: `${b.page ? `(I'm on the ${String(b.page).slice(0, 30)} page.) ` : ''}${q}` }],
    });
    if (!res.parsed_output) return NextResponse.json({ answer: "I couldn't answer that one. Send it as a ticket and you'll get an answer there.", found: false });
    return NextResponse.json(res.parsed_output);
  } catch (e) {
    console.error('support ask', (e as Error).message);
    return NextResponse.json({ error: 'Help is busy right now. Try again, or send a ticket.' }, { status: 500 });
  }
}
