// "Why isn't this agent's Quo reaching Dispatch?" (George, 2026-11-30: Bradley's Quo was set up but nothing arrived).
// Takes what Quo's own API says about the workspace (its numbers and its webhooks) and what Dispatch has, and says in
// plain words what is wrong. Pure, tested in test/quoDiagnose.test.ts.

export const WEBHOOK_URL = 'https://www.dispatchdialer.com/api/quo/webhook';
export const NEEDED_EVENTS = ['call.ringing', 'call.completed', 'call.recording.completed', 'call.transcript.completed', 'message.received', 'message.delivered'];

export interface QuoHook { url: string; status?: string; events: string[] }
export interface QuoFacts {
  /** Both keys are on Vercel for this agent. */
  apiKey: boolean; signingKey: boolean;
  /** Quo's answer to "list phone numbers" with this key: the numbers, or the error. */
  numbers: string[] | null; numbersError?: string;
  /** Quo's answer to "list webhooks": the webhooks, or the error. */
  hooks: QuoHook[] | null; hooksError?: string;
  /** The numbers typed for this agent in Settings > Calling & texting. */
  dispatchNumbers: string[];
  /** When Dispatch last stored an event for this agent, and when a webhook last arrived with a signature that matched no key. */
  lastEvent: number | null; badSignatureAt: number | null; badSignatureFor?: string;
}
export interface Finding { level: 'ok' | 'warn' | 'bad'; text: string }

const d10 = (p: string) => p.replace(/\D/g, '').slice(-10);
const pretty = (p: string) => { const d = d10(p); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };
const isOurs = (u: string) => /^https:\/\/(www\.)?dispatchdialer\.com\/api\/quo\/webhook\/?$/i.test(u.trim()) || /^https:\/\/dispatch-omega-vert\.vercel\.app\/api\/quo\/webhook\/?$/i.test(u.trim());

export function diagnoseQuo(f: QuoFacts, now: number): Finding[] {
  const out: Finding[] = [];
  if (!f.apiKey || !f.signingKey) {
    out.push({ level: 'bad', text: `${!f.apiKey && !f.signingKey ? 'The API key and the signing secret are' : !f.apiKey ? 'The API key is' : 'The signing secret is'} missing on Vercel for this agent.` });
    if (!f.apiKey) return out;
  }
  if (f.numbers == null) { out.push({ level: 'bad', text: `Quo refused the API key (${f.numbersError || 'no answer'}). Copy a fresh API key from this agent's Quo workspace into Vercel and redeploy.` }); return out; }
  out.push({ level: 'ok', text: `The API key works. This Quo workspace has ${f.numbers.length ? f.numbers.map(pretty).join(', ') : 'no numbers'}.` });

  // numbers: what Settings has must be numbers of this workspace
  const theirs = new Set(f.numbers.map(d10));
  const wrong = f.dispatchNumbers.filter(n => !theirs.has(d10(n)));
  const unlisted = f.numbers.filter(n => !f.dispatchNumbers.some(x => d10(x) === d10(n)));
  if (!f.dispatchNumbers.length) out.push({ level: 'bad', text: 'No Quo number is typed for this agent in Settings > Calling & texting.' });
  else if (wrong.length) out.push({ level: 'bad', text: `Settings has ${wrong.map(pretty).join(', ')}, which ${wrong.length === 1 ? 'is not a number' : 'are not numbers'} in this Quo workspace. The keys on Vercel may belong to a different workspace than the number.` });
  else out.push({ level: 'ok', text: 'The Quo number in Settings belongs to this workspace.' });
  if (unlisted.length && f.dispatchNumbers.length && !wrong.length) out.push({ level: 'warn', text: `This workspace also has ${unlisted.map(pretty).join(', ')}, not in Settings. Calls on ${unlisted.length === 1 ? 'that line' : 'those lines'} still count for this agent.` });

  // webhooks
  if (f.hooks == null) out.push({ level: 'warn', text: `Quo would not list this workspace's webhooks (${f.hooksError || 'no answer'}), so the webhook has to be checked by eye in Quo > Settings > Webhooks.` });
  else {
    const ours = f.hooks.filter(h => isOurs(h.url));
    if (!ours.length) {
      const near = f.hooks.filter(h => /dispatch/i.test(h.url));
      // Quo's API only lists webhooks made through the API, not ones added by hand in the Quo app (George's own works
      // and is not listed), so an empty list proves nothing (George, 2026-11-30)
      if (near.length) out.push({ level: 'bad', text: `The webhook address is wrong: ${near.map(h => h.url).join(', ')}. It must be exactly ${WEBHOOK_URL}` });
      else out.push({ level: 'warn', text: `Quo doesn't show webhooks added by hand in the Quo app, so check it by eye in Quo > Settings > Webhooks: address exactly ${WEBHOOK_URL}, switched on, and all six events ticked (${NEEDED_EVENTS.join(', ')}).` });
    } else {
      for (const h of ours) {
        if (!/^https:\/\/www\./i.test(h.url.trim()) && /dispatchdialer\.com/i.test(h.url)) out.push({ level: 'bad', text: `The webhook address is missing "www": ${h.url}. Quo does not follow the redirect. Change it to ${WEBHOOK_URL}` });
        if (h.status && !/^enabled$/i.test(h.status)) out.push({ level: 'bad', text: `The webhook is switched off in Quo (status: ${h.status}). Turn it on.` });
        const missing = NEEDED_EVENTS.filter(e => !h.events.includes(e));
        if (missing.length) out.push({ level: missing.includes('call.completed') || missing.includes('message.received') ? 'bad' : 'warn', text: `The webhook is missing these events: ${missing.join(', ')}. Tick them in Quo.` });
        else out.push({ level: 'ok', text: 'The webhook points at Dispatch with all six events ticked.' });
      }
    }
  }

  // signature and arrivals
  const recentBad = f.badSignatureAt != null && now - f.badSignatureAt < 7 * 86_400_000;
  if (f.lastEvent) out.push({ level: 'ok', text: 'Dispatch has stored events for this agent, so the connection has worked.' });
  else if (recentBad) out.push({ level: 'bad', text: `Quo IS sending to Dispatch, but the signing secret does not match${f.badSignatureFor ? ` (the last one was for ${pretty(f.badSignatureFor)})` : ''}. Open the webhook in this agent's Quo, copy its signing secret, and put it on Vercel as this agent's QUO_SIGNING_KEY, then redeploy.` });
  else if (!out.some(x => x.level === 'bad')) out.push({ level: 'warn', text: 'Everything Dispatch can check looks right, and nothing has arrived. Make one test call from this Quo number, then check again in a minute.' });
  return out;
}
