// Agent sign-up (src/signup/signup.ts). GET: this sign-in's request and who they can be under. POST: send the request.
// Anyone signed in can call it; nothing here reads or changes team data.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../src/live/server';
import { cleanSignup } from '../../../src/signup/signup';
import { emailGeorge, getSignup, putSignup } from '../../../src/signup/server';

async function who(db: ReturnType<typeof adminDb>, req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data.user?.email ? { uid: data.user.id, email: data.user.email.toLowerCase(), name: String(data.user.user_metadata?.full_name ?? '') } : null;
}
async function leads(db: ReturnType<typeof adminDb>) {
  const { data } = await db.from('people').select('agent_id,name,role').in('role', ['admin', 'lead']);
  return ((data ?? []) as { agent_id: string; name: string }[]).map(r => ({ id: r.agent_id, name: r.name }));
}

export async function GET(req: Request) {
  const db = adminDb();
  const me = await who(db, req);
  if (!me) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const s = await getSignup(db, me.uid);
  return NextResponse.json({ request: s ? { status: s.status, name: s.name, at: s.at } : null, leads: await leads(db), name: me.name, email: me.email });
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await who(db, req);
    if (!me) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
    const { data: on } = await db.from('people').select('agent_id').ilike('email', me.email).maybeSingle();
    if (on) return NextResponse.json({ error: 'You are already on the team. Reload the page.' }, { status: 409 });
    const old = await getSignup(db, me.uid);
    if (old?.status === 'declined') return NextResponse.json({ error: 'This request was declined. Talk to your upline.' }, { status: 403 });
    const ls = await leads(db);
    const s = cleanSignup(await req.json().catch(() => ({})), me.uid, me.email, ls.map(l => l.id), Date.now());
    if ('error' in s) return NextResponse.json(s, { status: 400 });
    await putSignup(db, s);
    if (!old) await emailGeorge(db, s, ls.find(l => l.id === s.lead)?.name ?? s.lead);
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
