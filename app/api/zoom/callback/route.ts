// Zoom sends the agent back here after they allow Dispatch (George, 2026-12-07). The signed state says whose Zoom it is.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { readState, zoomExchange } from '../../../../src/zoom/zoom';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const home = (q: string) => NextResponse.redirect(`https://www.dispatchdialer.com/?zoom=${q}`);
  const agent = readState(u.searchParams.get('state') ?? '');
  const code = u.searchParams.get('code');
  if (!agent) return home('expired');
  if (!code) return home('declined');
  try { await zoomExchange(adminDb(), agent, code); return home('connected'); }
  catch (e) { console.error('zoom callback', (e as Error).message); return home('failed'); }
}
