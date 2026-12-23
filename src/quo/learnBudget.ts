// Integer microdollars. Each request is prepaid under the same revision lock as the cursor.
// Sonnet 5.5 at $2/M input, $10/M output. Bound serialized input at one token per byte
// plus 30k tokens of framing headroom. No web tools, caching or SDK retries.
export const CAP = 25_000_000;
export const HOLD = 600_000;
export const MAX_OUTPUT = 16_000;
export const MAX_BYTES = 180_000;
export function reserve(spent = 0) {
  if (!Number.isSafeInteger(spent) || spent < 0 || spent + HOLD > CAP) return null;
  return spent + HOLD;
}
export function settle(held: number, usage?: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }) {
  if (!usage || !Number.isSafeInteger(usage.input_tokens) || !Number.isSafeInteger(usage.output_tokens) ||
      usage.input_tokens <= 0 || usage.output_tokens <= 0 || usage.cache_creation_input_tokens || usage.cache_read_input_tokens) return held;
  return held - HOLD + usage.input_tokens * 2 + usage.output_tokens * 10;
}
