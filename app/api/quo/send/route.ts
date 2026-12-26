// Sends one text through Quo for the signed-in agent. The Quo key stays here on the server.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { checkText, sendTextRequest } from '../../../../src/quo/quo';
import { quoNumbers } from '../../../../src/team/agents';
import { quoKeyFor } from '../../../../src/quo/keys';
import { checkText as mayText, claimText, TEXT_REFUSED, textStatus } from '../../../../src/optout/textGate';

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
    const check = await mayText(db, to);
    if (check !== 'ok') return NextResponse.json({ error: TEXT_REFUSED[check], ...(check === 'unknown' ? { held: true } : { refused: check }) }, { status: textStatus(check) });
    const claim = await claimText(db, agent.id, { to, words: String(content ?? '') });
    if (!claim.ok) return claim.dup ? NextResponse.json({ ok: true, duplicate: true }) : NextResponse.json({ error: claim.error, held: true }, { status: 503 });
    const { url, init } = sendTextRequest(t, key);
    const r = await fetch(url, init).catch(async e => { await claim.undo().catch(() => {}); throw e; });
    const body = await r.text();
    if (!r.ok) { await claim.undo().catch(() => {}); return NextResponse.json({ error: `Quo said ${r.status}: ${body.slice(0, 300)}` }, { status: 502 }); }
    let id = ''; try { id = String((JSON.parse(body) as { data?: { id?: string } }).data?.id ?? ''); } catch { /* sent; the id is only a note */ }
    await claim.done(id).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
