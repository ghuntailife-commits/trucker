// Sends one text through Quo for the signed-in agent. The Quo key stays here on the server.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { checkText, sendTextRequest } from '../../../../src/quo/quo';
import { quoNumbers } from '../../../../src/team/agents';
import { quoKeyFor } from '../../../../src/quo/keys';
import { checkText as mayText, claimText, lastLook, refusedStatus, TEXT_REFUSED, textStatus, UNSURE, type TextCheck } from '../../../../src/optout/textGate';
import type { SaidById } from '../../../../src/optout/consent';

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { to, content } = await req.json() as { to: string; content: string };
    const agent = (await teamSettings(db))?.agents.find(a => a.id === me.agentId);
    if (!agent?.quo) return NextResponse.json({ error: 'Quo is not turned on for you in Settings.' }, { status: 400 });
    const t = { from: quoNumbers(agent.quoNumber)[0] ?? '', to, content };
    const problem = checkText(t);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const key = quoKeyFor(agent.id);
    if (!key) return NextResponse.json({ error: 'No Quo API key on Vercel for you yet.' }, { status: 500 });
    // right before it goes: Do Not Call and STOP (held when that can't be checked, George D7), and once only
    const heard: SaidById = new Map();
    const no = (c: Exclude<TextCheck, 'ok'>) => NextResponse.json({ error: TEXT_REFUSED[c], ...(c === 'unknown' ? { held: true } : { refused: c }) }, { status: textStatus(c) });
    const check = await mayText(db, to, undefined, heard, 'manual');
    if (check !== 'ok') return no(check);
    const claim = await claimText(db, agent.id, { to, words: String(content ?? '') });
    if (!claim.ok) {
      if (!claim.dup) return NextResponse.json({ error: claim.error, held: true }, { status: 503 });
      return claim.state === 'sent' ? NextResponse.json({ ok: true, duplicate: true }) : NextResponse.json({ error: UNSURE, unsure: true }, { status: 409 });
    }
    // if a claim can't be saved it simply stays, which can only stop a repeat, never cause one
    const keep = (p: Promise<void>) => p.catch(e => console.error('text claim', (e as Error).message));
    const { url, init } = sendTextRequest(t, key);
    const last = await lastLook(db, to, heard);   // nothing comes between this and Quo
    if (last !== 'ok') { await keep(claim.undo()); return no(last); }
    const r = await fetch(url, init).catch(e => { console.error('quo text: no answer', (e as Error).message); return null; });
    if (!r || (!r.ok && !refusedStatus(r.status))) { await keep(claim.unsure()); return NextResponse.json({ error: UNSURE, unsure: true }, { status: 502 }); }
    const body = await r.text().catch(() => '');
    if (!r.ok) { await keep(claim.undo()); return NextResponse.json({ error: `Quo said ${r.status}: ${body.slice(0, 300)}` }, { status: 502 }); }
    let id = ''; try { id = String((JSON.parse(body) as { data?: { id?: string } }).data?.id ?? ''); } catch { /* sent; the id is only a note */ }
    await keep(claim.done(id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
