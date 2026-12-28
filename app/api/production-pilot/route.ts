// Production pilot (T-030): George only, off unless PRODUCTION_PILOT is "on". The switch and the sign-in are checked before
// anything is read or written. Nothing here is cached, shared with the team, or sent anywhere.
import { adminDb, whoIsCalling } from '../../../src/live/server';
import { mayUsePilot, PILOT_AGENT, pilotOn } from '../../../src/productionPilot/access';
import { supabaseStore } from '../../../src/productionPilot/server';
import { Ask, handle, loadAll } from '../../../src/productionPilot/service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
const ET = 'America/New_York', MAX_BYTES = 4_000_000;

const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Authorization, X-Dispatch-Viewing', 'X-Content-Type-Options': 'nosniff' } });
const off = () => reply(404, { error: 'Not found' });

async function gate(req: Request) {
  const db = adminDb(), me = await whoIsCalling(db, req.headers.get('authorization')), g = mayUsePilot(me, req.headers.get('x-dispatch-viewing'));
  return g.ok ? { store: supabaseStore(db, PILOT_AGENT) } : { no: reply(g.status, { error: g.status === 401 ? 'Sign in again.' : 'Not available.' }) };
}
const guarded = (work: (req: Request) => Promise<Response>) => async (req: Request) => {
  if (!pilotOn()) return off();
  try { return await work(req); } catch (e) { console.error(e instanceof Error && e.message.startsWith('production pilot') ? e.message : 'production pilot: failed'); return reply(503, { error: req.method === 'GET' ? 'Could not reach the saved data.' : 'Could not confirm that with the saved data. Try again, it can\u2019t save twice.' }); }
};

export const GET = guarded(async req => {
  const g = await gate(req);
  return g.no ?? reply(200, await loadAll(g.store!, PILOT_AGENT, Date.now()));
});

export const POST = guarded(async req => {
  const g = await gate(req);
  if (g.no) return g.no;
  const text = await req.text();
  if (text.length > MAX_BYTES) return reply(413, { error: 'That is too large.' });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return reply(400, { error: 'That request could not be read.' }); }
  const ask = Ask.safeParse(body);
  if (!ask.success) return reply(400, { error: ask.error.issues.find(i => i.message.startsWith('Pick'))?.message ?? 'Something in that form is not filled in right.' });
  const r = await handle(ask.data, g.store!, PILOT_AGENT, Date.now(), ET);
  return reply(r.status, r.body);
});
