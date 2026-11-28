// Each agent's own voicemail greeting (George, 2026-11-28): recorded in Dispatch, or typed for a voice to read.
// Kept in kv dispatch-vm-<agent>; a recording is an 8 kHz WAV that Twilio plays from /api/twilio/greeting.
// Pure, tested in test/greeting.test.ts.
import { createHmac } from 'node:crypto';

export interface Greeting { kind: 'standard' | 'recorded' | 'typed'; text?: string; wav?: string; v?: number }

export const STANDARD_GREETING = 'Sorry we missed your call. Please leave your name and a good time to call you back.';
export const GREETING_MAX_CHARS = 400;
export const GREETING_MAX_SECS = 60;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const greetingKey = (secret: string, agent: string, v: number) => createHmac('sha256', secret).update(`vm:${agent}:${v}`).digest('hex').slice(0, 24);

/** What the caller hears before the beep. */
export function greetingTwiml(g: Greeting | null | undefined, o: { base: string; secret: string; agent: string | null }): string {
  if (g?.kind === 'recorded' && g.wav && o.agent) {
    const v = g.v ?? 0;
    return `<Play>${esc(`${o.base}/api/twilio/greeting/${encodeURIComponent(o.agent)}?v=${v}&k=${greetingKey(o.secret, o.agent, v)}`)}</Play>`;
  }
  if (g?.kind === 'typed' && g.text?.trim()) return `<Say voice="Polly.Joanna-Neural">${esc(g.text.trim().slice(0, GREETING_MAX_CHARS))}</Say>`;
  return `<Say voice="Polly.Joanna">${STANDARD_GREETING}</Say>`;
}
