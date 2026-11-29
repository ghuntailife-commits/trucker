// The browser's pass to call through Telnyx as the signed-in agent (George, 2026-11-28). Each agent gets their own
// browser phone login at Telnyx the first time; the pass is a short-lived token for it.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { credFor, readSetup, telnyxApi } from '../../../../src/telnyx/server';
import { telnyxEnv, telnyxMissing } from '../../../../src/telnyx/telnyx';

export async function POST(req: Request) {
  try {
    if (!telnyxEnv()) return NextResponse.json({ error: `Telnyx is not set up on Vercel yet (missing ${telnyxMissing().join(', ')}).` }, { status: 400 });
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const [team, setup] = await Promise.all([teamSettings(db), readSetup(db)]);
    const agent = team?.agents.find(a => a.id === me.agentId);
    if (!agent?.twilio) return NextResponse.json({ error: 'Calling through Dispatch is not turned on for you in Settings.' }, { status: 400 });
    if (!setup) return NextResponse.json({ error: 'Telnyx needs setting up first: Settings > Calling & texting > Set up Telnyx.' }, { status: 400 });
    const cred = await credFor(db, agent.id, setup);
    const token = (await telnyxApi<string>(`/telephony_credentials/${cred.id}/token`, { method: 'POST', text: true })).trim();
    if (!token || token.startsWith('{')) return NextResponse.json({ error: 'Telnyx did not give a calling pass.' }, { status: 502 });
    return NextResponse.json({ token, identity: agent.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
