// Claude's opening paragraph for the meeting email (George, 2026-11-29), from this agent's call and Meet notes
// with the contact. No notes: says so, and the agent types their own.
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { PRES_TYPE } from '../../../../src/meet/present';
import { meetingOpening, nothingToGoOn, openingInput, type OpeningKind, type OpeningNote } from '../../../../src/email/opening';
import { aiClient } from '../../../../src/ai/spend';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' }, { status: 500 });
    const b = await req.json() as { first?: string; phones?: string[]; contactId?: string; contactText?: string; hint?: string; kind?: string };
    const kind: OpeningKind = b.kind === 'sale' || b.kind === 'nosale' ? b.kind : 'meeting';
    const tens = (b.phones ?? []).map(p => String(p).replace(/\D/g, '').slice(-10)).filter(p => p.length === 10).slice(0, 3);
    const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
    const notes: OpeningNote[] = [];
    if (tens.length) {
      const { data } = await db.from('quo_events').select('type,at,ai_note,phone,payload').eq('agent_id', me.agentId)
        .in('type', ['call.transcript.completed', PRES_TYPE]).gte('at', since).or(tens.map(t => `phone.like.%${t}`).join(','))
        .not('ai_note', 'is', null).order('at', { ascending: false }).limit(12);
      for (const e of data ?? []) if (e.ai_note) notes.push({ at: Date.parse(e.at), source: e.type === PRES_TYPE ? 'meet' : 'call', note: String(e.ai_note) });
    }
    const o = { first: String(b.first ?? ''), notes, contactText: String(b.contactText ?? ''), hint: String(b.hint ?? '') };
    // policy summary and benefits emails: only when there is a real transcript to tailor it from
    if (kind === 'meeting' ? nothingToGoOn(o) : !notes.length) return NextResponse.json({ error: 'none', notes: 0 });
    const opening = await meetingOpening(aiClient('Email openings', me.agentId), openingInput(o), kind);
    return opening ? NextResponse.json({ ok: true, opening, notes: notes.length }) : NextResponse.json({ error: 'Claude did not write one. Type your own, or try again.' }, { status: 502 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
