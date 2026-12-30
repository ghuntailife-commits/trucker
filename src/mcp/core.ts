// Dispatch as a Claude connector (George, 2026-12-01): an MCP server over streamable HTTP, so a Claude task can text
// contacts through Dispatch's numbers and read the thread back. This file is the protocol and the pure parts
// (JSON-RPC, thread lines, STOP check); app/api/mcp/[key]/route.ts does the sending and reading. Tested in test/mcp.test.ts.
export const SERVER = { name: 'dispatch', version: '1.0.0' };
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };
export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
export interface Tool { name: string; description: string; inputSchema: Record<string, unknown>; run: (args: Record<string, unknown>) => Promise<ToolResult> }

export const ok = (text: string, data?: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) });
export const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

/** Answers one JSON-RPC message; null for a notification (no reply). */
export async function handleRpc(m: Rpc, tools: Tool[], instructions: string): Promise<Record<string, unknown> | null> {
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: m.id ?? null, result });
  const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return error(-32600, 'Invalid request');
  if (m.id === undefined) return null;   // notifications/initialized and friends
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return reply({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions });
    }
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: tools.map(({ run: _r, ...t }) => t) });
    case 'tools/call': {
      const t = tools.find(x => x.name === m.params?.name);
      if (!t) return error(-32602, `Unknown tool: ${String(m.params?.name)}`);
      try { return reply(await t.run((m.params?.arguments ?? {}) as Record<string, unknown>)); }
      catch (e) { return reply(fail((e as Error).message)); }
    }
    default: return error(-32601, `Method not found: ${m.method}`);
  }
}

/** One stored text (quo_events row) as a thread line. Works for Dispatch (Twilio/Telnyx) and Quo rows. */
type Row = { type: string; at: string; payload?: Record<string, unknown> | null };
export function textOf(r: Row): string {
  const p = (r.payload ?? {}) as { text?: string; body?: string; data?: Record<'object' | 'resource', { text?: string; body?: string; content?: string; media?: unknown[] } | undefined> };
  const o = p.data?.resource ?? p.data?.object;   // resource: Quo's 2026 webhooks
  const t = p.text ?? o?.text ?? o?.body ?? o?.content ?? p.body ?? '';
  const pics = Array.isArray(o?.media) && o!.media!.length && !/\[a picture|pictures\]/.test(t) ? ` [${o!.media!.length === 1 ? 'a picture' : `${o!.media!.length} pictures`}]` : '';
  return (String(t) + pics).replace(/\s+/g, ' ').trim();
}
export const direction = (type: string) => (/received|incoming/.test(type) ? 'in' : 'out');
export function threadLines(rows: Row[], limit: number): { direction: 'in' | 'out'; at: string; text: string }[] {
  const seen = new Set<string>();
  return [...rows].sort((a, b) => b.at.localeCompare(a.at))
    .filter(r => /^message\.(sent|received|delivered)$/.test(r.type) && r.type !== 'message.delivered')
    .map(r => ({ direction: direction(r.type) as 'in' | 'out', at: new Date(r.at).toISOString(), text: textOf(r) }))
    .filter(l => { const k = `${l.direction}|${l.at.slice(0, 19)}|${l.text}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}

const STOP = /^\s*(stop|stopall|stop all|unsubscribe|cancel|end|quit|opt[\s-]?out|revoke)\s*[.!]*\s*$/i;
const START = /^\s*(start|unstop|yes|subscribe)\s*[.!]*\s*$/i;
/** The note Dispatch adds after the words of a text that came with pictures (src/twilio/sms.ts, src/telnyx/sms.ts, textOf). */
const PICS = /\s*\[(a picture|\d+ pictures)\]\s*$/;
/** Is this whole text a STOP or a START word? Pictures sent with it don't change what they said. */
export function stopWord(text: string): 'stop' | 'start' | null {
  const t = text.replace(PICS, '');
  return START.test(t) ? 'start' : STOP.test(t) ? 'stop' : null;
}
/** Did this person text STOP (and not START since)? Lines newest first. */
export function optedOut(lines: { direction: 'in' | 'out'; text: string }[]): boolean {
  for (const l of lines) { const w = l.direction === 'in' ? stopWord(l.text) : null; if (w) return w === 'stop'; }
  return false;
}
export const d10 = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-10);
