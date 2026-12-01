// The Dispatch connector's protocol and pure parts (made-up numbers only).
import { describe, expect, it } from 'vitest';
import { handleRpc, ok, threadLines, optedOut, type Tool } from '../src/mcp/core';

const echo: Tool = { name: 'echo', description: 'x', inputSchema: { type: 'object' }, run: async a => ok(String(a.v)) };
describe('mcp protocol', () => {
  it('initializes, lists and calls tools', async () => {
    const i = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, [echo], 'hi') as { result: { protocolVersion: string } };
    expect(i.result.protocolVersion).toBe('2025-03-26');
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, [echo], '')).toBeNull();
    const l = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, [echo], '') as { result: { tools: { name: string; run?: unknown }[] } };
    expect(l.result.tools[0]).toEqual({ name: 'echo', description: 'x', inputSchema: { type: 'object' } });
    const c = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { v: 7 } } }, [echo], '') as { result: { content: { text: string }[] } };
    expect(c.result.content[0].text).toBe('7');
    expect(await handleRpc({ jsonrpc: '2.0', id: 4, method: 'nope' }, [echo], '')).toMatchObject({ error: { code: -32601 } });
  });
});
describe('threads', () => {
  const rows = [
    { type: 'message.sent', at: '2026-12-01T15:00:00Z', payload: { text: 'Hi Sam' } },
    { type: 'message.received', at: '2026-12-01T15:05:00Z', payload: { data: { object: { text: 'Who is this?', media: [] } } } },
    { type: 'message.received', at: '2026-12-01T15:06:00Z', payload: { data: { object: { body: 'STOP' } } } },
    { type: 'call.dialed', at: '2026-12-01T15:07:00Z', payload: {} },
  ];
  it('newest first, both directions, texts only', () => {
    const t = threadLines(rows, 10);
    expect(t.map(l => `${l.direction}:${l.text}`)).toEqual(['in:STOP', 'in:Who is this?', 'out:Hi Sam']);
    expect(threadLines(rows, 1)).toHaveLength(1);
  });
  it('STOP blocks until START', () => {
    expect(optedOut(threadLines(rows, 10))).toBe(true);
    expect(optedOut([{ direction: 'in', text: 'START' }, { direction: 'in', text: 'stop' }])).toBe(false);
    expect(optedOut([{ direction: 'in', text: 'please stop by tomorrow' }])).toBe(false);
  });
});
