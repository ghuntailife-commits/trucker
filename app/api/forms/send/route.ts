// Sends filled questionnaires as PDF attachments from the signed-in agent's own Gmail (George, 2026-12-11).
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { accessToken } from '../../../../src/calendar/google';
import { buildMime, fromHeader } from '../../../../src/email/mime';
import { checkFormsMail, type FormsMail } from '../../../../src/forms/send';
import { signatureHtml, type Signature } from '../../../../src/email/followUp';
import { readFile } from 'fs/promises';
import path from 'path';

const ASSETS = path.join(process.cwd(), 'assets', 'email');
const fromDataUrl = (u: string): { mime: string; data: Buffer } | null => {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(u ?? '');
  return m ? { mime: m[1], data: Buffer.from(m[2], 'base64') } : null;
};

export const maxDuration = 60;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const body = await req.json() as FormsMail & { fromName?: string; signature?: Signature | null };
    const m = checkFormsMail(body);
    if ('error' in m) return NextResponse.json({ error: m.error }, { status: 400 });
    const { data: tok } = await db.from('google_tokens').select('refresh_token,email').eq('agent_id', me.agentId).maybeSingle();
    if (!tok?.refresh_token) return NextResponse.json({ error: 'Connect Google first, so the email can go out from your Gmail.', reconnect: true }, { status: 400 });
    let token: string;
    try { token = await accessToken(tok.refresh_token); }
    catch (e) { return NextResponse.json({ error: (e as Error).message === 'RECONNECT' ? 'Your Google connection expired. Connect Google again.' : (e as Error).message, reconnect: (e as Error).message === 'RECONNECT' }, { status: 400 }); }
    const name = String(body.fromName ?? '').slice(0, 80);
    // the agent's email signature under the message (George, 2026-12-11), with its photo and logo inline
    const sig = body.signature && typeof body.signature.name === 'string' ? body.signature : null;
    const inline: { filename: string; mime: string; data: Buffer; cid: string }[] = [];
    if (sig) {
      const photo = sig.photo ? fromDataUrl(sig.photo) : null;
      if (photo) inline.push({ filename: `signature-photo.${photo.mime === 'image/png' ? 'png' : 'jpg'}`, mime: photo.mime, data: photo.data, cid: 'sigphoto' });
      inline.push({ filename: 'signature-logo.png', mime: 'image/png', data: await readFile(path.join(ASSETS, 'logo.png')), cid: 'siglogo' });
    }
    const sigText = sig ? `\n\n${[sig.name, sig.title, sig.phone, sig.email].filter(Boolean).join('\n')}` : '';
    const raw = buildMime({ from: name ? fromHeader(name, tok.email) : tok.email, to: m.to.join(', '), cc: m.cc.join(', '), subject: m.subject,
      text: m.text + sigText, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${esc(m.text)}</div>${sig ? `<br>${signatureHtml({ ...sig, photo: inline.some(p => p.cid === 'sigphoto') ? 'x' : '' })}` : ''}`, inline,
      files: m.files.map(f => ({ filename: f.name, mime: 'application/pdf', data: f.data })) });
    const r = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'message/rfc822' }, body: raw });
    const j = await r.json().catch(() => ({})) as { id?: string; error?: { message?: string } };
    if (!r.ok) {
      const scope = r.status === 403 && /insufficient|scope|permission/i.test(j.error?.message ?? '');
      return NextResponse.json({ error: scope ? 'Dispatch needs permission to send email from your Gmail. Connect Google again and allow sending email.' : `Gmail: ${j.error?.message ?? r.status}`, reconnect: scope }, { status: scope ? 400 : 502 });
    }
    return NextResponse.json({ ok: true, id: j.id, to: m.to, from: tok.email });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
