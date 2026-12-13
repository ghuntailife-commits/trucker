// One piece of a training video's sound (src/arc/videoServer.ts). Called by the server itself with a signed key,
// so each 15-minute piece gets its own time limit.
import { NextResponse, after } from 'next/server';
import { publicUrl } from '../../../../../src/twilio/server';
import { stepOk, stepVideo } from '../../../../../src/arc/videoServer';

export const maxDuration = 300;

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { id?: string; i?: number; k?: string };
  const id = String(b.id ?? ''), i = Number(b.i);
  if (!/^v[\w]{4,30}$/.test(id) || !Number.isInteger(i) || i < 0 || !stepOk(id, i, String(b.k ?? ''))) return NextResponse.json({ error: 'not allowed' }, { status: 403 });
  after(() => stepVideo(publicUrl(req).base, id, i));
  return NextResponse.json({ ok: true });
}
