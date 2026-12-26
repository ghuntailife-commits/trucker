// Dispatch as a Claude connector (George, 2026-12-01). MCP over streamable HTTP, stateless: each POST carries one
// JSON-RPC message (or a batch) and gets JSON back. The secret in the URL is the key: made and revoked in Settings >
// Calling & texting > Claude connector; only its fingerprint is stored. Texts go out as the agent the key belongs to.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { phoneForms, publicUrl } from '../../../../src/twilio/server';
import { sendText, textNumbers } from '../../../../src/twilio/sendText';
import { KEYS, fingerprint } from '../../../../src/mcp/keys';
import { d10, fail, handleRpc, ok, optedOut, threadLines, type Rpc, type Tool } from '../../../../src/mcp/core';

export const maxDuration = 30;

const INSTRUCTIONS = 'Dispatch texts contacts from the agent\'s own Dispatch numbers. Read the thread with get_thread before texting someone, '
  + 'pass an idempotencyKey to send_text so a retry never texts twice, and never text a number that replied STOP (send_text refuses it).';

async function thread(phone: string, limit: number) {
  const { data, error } = await adminDb().from('quo_events').select('type,at,payload').in('phone', phoneForms(phone))
    .in('type', ['message.sent', 'message.received']).order('at', { ascending: false }).limit(Math.min(200, limit * 2 + 10));
  if (error) throw new Error(`Could not read the texts: ${error.message}`);
  return threadLines((data ?? []) as { type: string; at: string; payload: Record<string, unknown> }[], limit);
}

function tools(agent: string, base: string): Tool[] {
  return [
    { name: 'list_numbers', description: 'The phone numbers Dispatch texts from. A text goes from the number the contact last heard from unless send_text names one of these.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: async () => { const n = await textNumbers(); return ok(n.length ? n.join('\n') : 'No texting numbers are set up.', { numbers: n }); } },
    { name: 'get_thread', description: 'Recent texts with one phone number, newest first, both directions, one per line as "direction | timestamp | text" (in = from them, out = from us).',
      inputSchema: { type: 'object', properties: { phone: { type: 'string', description: 'The contact\'s phone number, any format' }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }, required: ['phone'], additionalProperties: false },
      run: async a => {
        const p = d10(a.phone); if (p.length !== 10) return fail('phone must be a 10-digit US number.');
        const lines = await thread(p, Math.max(1, Math.min(100, Number(a.limit) || 20)));
        const stop = optedOut(lines);
        return ok((lines.length ? lines.map(l => `${l.direction} | ${l.at} | ${l.text}`).join('\n') : 'No texts with this number yet.') + (stop ? '\n(This person texted STOP: do not text them.)' : ''),
          { phone: `+1${p}`, optedOut: stop, messages: lines });
      } },
    { name: 'send_text', description: 'Texts one person from Dispatch. Refuses numbers that texted STOP. Pass an idempotencyKey (any unique string per intended text) so a retried run cannot send it twice.',
      inputSchema: { type: 'object', properties: { to: { type: 'string', description: 'The contact\'s phone number' }, content: { type: 'string', maxLength: 1600 },
        from: { type: 'string', description: 'Optional: one of list_numbers to send from' }, idempotencyKey: { type: 'string', maxLength: 120 } }, required: ['to', 'content'], additionalProperties: false },
      run: async a => {
        const to = d10(a.to); if (to.length !== 10) return fail('to must be a 10-digit US number.');
        const content = String(a.content ?? '').trim(); if (!content) return fail('content is empty.');
        const db = adminDb();
        const idem = String(a.idempotencyKey ?? '').trim().slice(0, 120);
        const part = idem ? `${agent}:${fingerprint(idem)}` : '';
        if (part) {
          const { data } = await db.from('kv').select('value').eq('key', 'dispatch-mcp-sent').eq('part', part).maybeSingle();
          const was = data?.value as { id: string; from: string; to: string } | undefined;
          if (was) return ok(`Already sent with this idempotencyKey (message ${was.id}). Not sent again.`, { id: was.id, from: was.from, to: was.to, duplicate: true });
        }
        if (optedOut(await thread(to, 50))) return fail('This person texted STOP. Not sent.');
        const r = await sendText({ agentId: agent, base, to, content, fromWanted: a.from ? String(a.from) : undefined, via: 'claude', ...(idem ? { key: `mcp:${idem}` } : {}) });
        if ('error' in r) return fail(r.error);
        if (r.duplicate) return ok(`This same text already went to +1${to} a moment ago${r.id ? ` (message ${r.id})` : ''}. Not sent again.`, { id: r.id, to: `+1${to}`, duplicate: true });
        if (part) await db.from('kv').upsert({ key: 'dispatch-mcp-sent', part, owner: agent, value: { id: r.id, from: r.from, to: `+1${to}`, at: Date.now() }, updated_at: new Date().toISOString() });
        return ok(`Sent to +1${to} from ${r.from}. Message ${r.id}.`, { id: r.id, from: r.from, to: `+1${to}` });
      } },
  ];
}

async function agentFor(key: string): Promise<string | null> {
  if (!/^[\w-]{20,100}$/.test(key)) return null;
  const db = adminDb();
  const { data } = await db.from('kv').select('value').eq('key', KEYS).eq('part', fingerprint(key)).maybeSingle();
  const v = data?.value as { agent?: string; off?: boolean } | undefined;
  if (!v?.agent || v.off) return null;
  void db.from('kv').update({ value: { ...v, lastUsed: Date.now() } }).eq('key', KEYS).eq('part', fingerprint(key)).then(() => null, () => null);
  return v.agent;
}

export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  let agent: string | null;
  try { agent = await agentFor(key); }
  catch (e) { return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: (e as Error).message } }, { status: 500 }); }
  if (!agent) return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'This Dispatch connector link is off or wrong. Make a new one in Dispatch Settings.' } }, { status: 401 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 }); }
  const t = tools(agent, publicUrl(req).base);
  const many = Array.isArray(body);
  const out = (await Promise.all((many ? body as Rpc[] : [body as Rpc]).map(m => handleRpc(m, t, INSTRUCTIONS)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202 });
  return NextResponse.json(many ? out : out[0]);
}
export async function GET() { return new Response('Dispatch MCP: POST JSON-RPC here.', { status: 405, headers: { Allow: 'POST' } }); }
export async function DELETE() { return new Response(null, { status: 405, headers: { Allow: 'POST' } }); }
