// The Approve link in George's email (src/signup/server.ts emailGeorge). GET shows the request with an Approve
// button (email scanners open links, so opening alone never approves); the button POSTs back here.
import { adminDb } from '../../../../src/live/server';
import { approveOk } from '../../../../src/signup/signup';
import { approveSignup, getSignup } from '../../../../src/signup/server';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const page = (body: string) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dispatch</title>
<body style="font:16px/1.5 system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;color:#111">${body}</body>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function read(url: URL | URLSearchParams) {
  const p = url instanceof URL ? url.searchParams : url;
  const uid = p.get('uid') ?? '', exp = Number(p.get('exp')), k = p.get('k') ?? '';
  return { uid, exp, k, ok: approveOk(uid, exp, k) };
}

export async function GET(req: Request) {
  const q = await read(new URL(req.url));
  if (!q.ok) return page('<p>This link has expired. Approve in Dispatch: Settings &gt; Agents.</p>');
  const s = await getSignup(adminDb(), q.uid);
  if (!s) return page('<p>That request is gone.</p>');
  if (s.status !== 'pending') return page(`<p>${esc(s.name)} was already ${s.status}.</p>`);
  return page(`<h2>${esc(s.name)} wants to join Dispatch</h2><p>${esc(s.email)} · licensed in ${esc(s.states.join(', '))} · ${esc(s.team)}</p>
<form method="post"><input type="hidden" name="uid" value="${esc(q.uid)}"><input type="hidden" name="exp" value="${q.exp}"><input type="hidden" name="k" value="${esc(q.k)}">
<button style="background:#1240e0;color:#fff;border:0;border-radius:6px;padding:12px 20px;font:600 16px system-ui;cursor:pointer">Approve ${esc(s.name.split(' ')[0])}</button></form>
<p style="color:#666">Approving puts them on the team with Dispatch calling on (Telnyx). To decline, use Dispatch: Settings &gt; Agents.</p>`);
}

export async function POST(req: Request) {
  const q = await read(new URLSearchParams(await req.text()));
  if (!q.ok) return page('<p>This link has expired. Approve in Dispatch: Settings &gt; Agents.</p>');
  const r = await approveSignup(adminDb(), q.uid, 'george');
  if ('error' in r) return page(`<p>Could not approve: ${esc(r.error)}</p>`);
  return page(`<h2>Approved</h2><p>They can sign in to Dispatch now as <b>${esc(r.agentId)}</b>. Their Today list starts empty: send them contacts from the Contact library.</p>`);
}
