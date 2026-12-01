// Admin: why isn't this agent's Quo reaching Dispatch? Asks Quo's API about the agent's workspace (numbers, webhooks)
// and compares with Settings and with what has arrived (George, 2026-11-30). Reads only; changes nothing in Quo.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { quoWorkspaces } from '../../../../src/quo/keys';
import { quoNumbers } from '../../../../src/team/agents';
import { diagnoseQuo, type QuoHook } from '../../../../src/quo/diagnose';

async function quoGet(path: string, apiKey: string): Promise<{ data?: unknown[]; error?: string }> {
  try {
    const r = await fetch(`https://api.openphone.com/v1/${path}`, { headers: { Authorization: apiKey }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => null) as { data?: unknown[]; message?: string } | null;
    if (!r.ok) return { error: `${r.status}${j?.message ? ` ${j.message}` : ''}` };
    return { data: Array.isArray(j?.data) ? j!.data : [] };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only the admin can run this check.' }, { status: 403 });
    const agent = (new URL(req.url).searchParams.get('agent') ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const team = await teamSettings(db);
    const a = team?.agents.find(x => x.id === agent);
    if (!a) return NextResponse.json({ error: 'No such agent.' }, { status: 404 });
    // an agent with their own Quo account has their own keys; everyone else is in George's workspace
    const ws = quoWorkspaces().find(w => w.agent === agent) ?? quoWorkspaces().find(w => w.agent === null);
    const apiKey = ws?.apiKey ?? '';
    const [nums, hooks, last, bad] = await Promise.all([
      apiKey ? quoGet('phone-numbers', apiKey) : Promise.resolve({ error: 'no key' } as { data?: unknown[]; error?: string }),
      apiKey ? quoGet('webhooks', apiKey) : Promise.resolve({ error: 'no key' } as { data?: unknown[]; error?: string }),
      db.from('quo_events').select('at').eq('agent_id', agent).or('payload->>source.is.null,payload->>source.neq.twilio').order('at', { ascending: false }).limit(1),
      db.from('kv').select('value').eq('key', 'dispatch-quo-diag').eq('part', agent).maybeSingle(),
    ]);
    const badV = bad.data?.value as { at?: number; ours?: string } | undefined;
    const findings = diagnoseQuo({
      apiKey: !!ws?.apiKey, signingKey: !!ws?.signing,
      numbers: nums.data ? (nums.data as { number?: string }[]).map(n => String(n.number ?? '')).filter(Boolean) : null, numbersError: nums.error,
      hooks: hooks.data ? (hooks.data as { url?: string; status?: string; events?: string[] }[]).map(h => ({ url: String(h.url ?? ''), status: h.status, events: Array.isArray(h.events) ? h.events.map(String) : [] } as QuoHook)) : null, hooksError: hooks.error,
      dispatchNumbers: quoNumbers(a.quoNumber),
      lastEvent: last.data?.[0]?.at ? Date.parse(last.data[0].at as string) : null,
      badSignatureAt: badV?.at ?? null, badSignatureFor: badV?.ours,
    }, Date.now());
    return NextResponse.json({ ok: true, ownWorkspace: ws?.agent === agent, findings });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
