// The eApp practice simulator: one self-contained page (assets/eapp/eapp-practice.html), for signed-in people on the team
// only. It is never in public/, because it carries the company's rates and forms.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../src/live/server';

export async function GET(req: Request) {
  try {
    const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const html = await readFile(path.join(process.cwd(), 'assets/eapp/eapp-practice.html'), 'utf8');
    return new Response(html, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error('eapp', e);
    return NextResponse.json({ error: 'The simulator could not be opened.' }, { status: 500 });
  }
}
