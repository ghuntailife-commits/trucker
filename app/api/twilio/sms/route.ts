// Sends one text from Dispatch's own local numbers (George, 2026-11-27). Only for agents with Dispatch texting on.
// The sending itself lives in src/twilio/sendText.ts (shared with the Claude connector, /api/mcp).
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { publicUrl } from '../../../../src/twilio/server';
import { sendText } from '../../../../src/twilio/sendText';

export async function POST(req: Request) {
  try {
    const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { to, content, media } = await req.json() as { to: string; content: string; media?: string };
    const r = await sendText({ agentId: me.agentId, base: publicUrl(req).base, to, content, media });
    return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true, from: r.from });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
