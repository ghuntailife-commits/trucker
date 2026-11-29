import { describe, expect, it } from 'vitest';
import { addUsage, costOf, usageFrom } from '../src/ai/spend';

describe('AI spend', () => {
  it('prices Sonnet at half of Opus', () => {
    expect(costOf('claude-sonnet-5-5', { input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(3);
    expect(costOf('claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(6);
  });
  it('adds calls up by feature', () => {
    let d = addUsage({}, 'Call notes', 'claude-sonnet-5-5', { input_tokens: 2000, output_tokens: 500 });
    d = addUsage(d, 'Call notes', 'claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 1000 });
    expect(d['Call notes'].calls).toBe(2);
    expect(d['Call notes'].inTok).toBe(4000);
    expect(d['Call notes'].usd).toBeCloseTo((3000 * 2 + 600 * 10 + 1000 * 0.1) / 1e6);
  });
  it('reads usage from a plain answer and from a stream', () => {
    expect(usageFrom('{"model":"claude-sonnet-5-5","usage":{"input_tokens":10,"output_tokens":5}}')).toEqual({ model: 'claude-sonnet-5-5', usage: { input_tokens: 10, output_tokens: 5 } });
    const sse = 'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-5-5","usage":{"input_tokens":100,"output_tokens":1}}}\n\n' +
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":400}}\n\n';
    expect(usageFrom(sse)).toEqual({ model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: 400 } });
    expect(usageFrom('not json')).toBeNull();
  });
});
