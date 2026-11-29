// "My AD&D" preview (George, 2026-11-28): the gift certificate with this agent's side filled in, as it goes out.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { cleanAddProfile, fillAddCert } from '../../../../src/email/addCert';
import { deliveredDate } from '../../../../src/email/followUp';

export async function POST(req: Request) {
  const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
  if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
  const p = cleanAddProfile(await req.json());
  if ('error' in p) return NextResponse.json({ error: p.error }, { status: 400 });
  const pdf = await fillAddCert(await readFile(path.join(process.cwd(), 'assets', 'email', 'add-certificate-blank.pdf')), p, deliveredDate(Date.now()));
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="AD&D Certificate.pdf"' } });
}
