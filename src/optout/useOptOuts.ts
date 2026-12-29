// Keeps this screen and the server in step on Do Not Call: tells the server when a number goes on, and learns which of
// this agent's numbers are on it because of someone else's contact or the library. Only numbers go up and come back.
import { useCallback, useEffect, useRef, useState } from 'react';
import { digits10 } from '../contacts/phones';
import type { Contact } from '../rules/types';
import { LIVE, db } from '../live/supabase';
import { numbersOn, optedBy, optedOut, optOutNumbers, undone } from './optOut';

const SETTLE_MS = 10_000;          // long enough to Undo a slip before it goes to the team
const RETRY_MS = 2 * 60_000;
const AGAIN_MS = 30 * 60_000;
const CALL_MS = 12_000;
export type CallLine = { carrier: 'twilio' | 'telnyx' } | { held: string };
const NONE: ReadonlySet<string> = new Set();

async function ask<T>(body: { call?: string; via?: 'twilio' | 'telnyx'; check?: string[]; add?: string[]; recheck?: string[] }, ms = 60_000): Promise<T> {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/optout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('Could not check Do Not Call.');
  return await r.json() as T;
}
async function blockedOf(body: Parameters<typeof ask>[0]): Promise<string[]> {
  const { blocked } = await ask<{ blocked?: string[] }>(body);
  if (!Array.isArray(blocked)) throw new Error('Could not check Do Not Call.');
  return blocked;
}

export function useOptOuts(agent: string, contacts: Contact[], ready: boolean) {
  const [elsewhere, setElsewhere] = useState<ReadonlySet<string>>(NONE);
  const now = useRef(contacts); now.current = contacts;
  const sent = useRef<Map<string, string[]> | null>(null);
  const askedTwice = useRef(new Set<string>());
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lines = useRef(new Map<string, CallLine>());
  const on = LIVE && ready;

  const sync = useCallback(async () => {
    clearTimeout(retry.current);
    const own = optedBy(now.current), before = sent.current, had = new Set([...(before?.values() ?? [])].flat());
    // the first time, everything already marked goes up; after that only what changed
    const add = [...new Set([...own.values()].flat())].filter(n => !had.has(n)), freed = before ? undone(before, now.current) : [];
    try {
      const blocked = await blockedOf({ check: now.current.flatMap(numbersOn), ...(add.length ? { add } : {}), ...(freed.length ? { recheck: freed.slice(0, 20) } : {}) });
      sent.current = own;
      // taken back, but the server still saw it on a saved list: this screen may not have saved yet, so ask once more
      const late = freed.filter(n => blocked.includes(n) && !askedTwice.current.has(n));
      if (late.length && before) {
        for (const n of late) askedTwice.current.add(n);
        sent.current = new Map([...own, ...[...before].filter(([id, nums]) => !own.has(id) && nums.some(n => late.includes(n)))]);
        retry.current = setTimeout(() => void sync(), 30_000);
      }
      const mine = optOutNumbers(now.current, false);
      setElsewhere(new Set(blocked.filter(n => !mine.has(n))));
    } catch { retry.current = setTimeout(() => void sync(), RETRY_MS); }   // offline, or the server is still preparing its list
  }, []);

  useEffect(() => { sent.current = null; setElsewhere(NONE); return () => clearTimeout(retry.current); }, [agent]);
  useEffect(() => {
    if (!on) return;
    void sync();
    const id = setInterval(() => { if (!document.hidden) void sync(); }, AGAIN_MS);
    return () => clearInterval(id);
  }, [on, agent, sync]);
  // a new Do Not Call result, or one taken back
  const count = on ? contacts.reduce((n, c) => n + (optedOut(c) ? 1 : 0), 0) : 0;
  useEffect(() => {
    if (!on || !sent.current) return;
    const id = setTimeout(() => void sync(), SETTLE_MS);
    return () => clearTimeout(id);
  }, [on, count, sync]);

  /** Before every call: may this number be called right now? Anything but a clear yes means it is not dialed. */
  const mayPlace = useCallback(async (num: string, via?: 'twilio' | 'telnyx'): Promise<'ok' | 'blocked' | 'unknown'> => {
    if (!LIVE) return 'ok';
    try {
      const { call, line } = await ask<{ call?: string; line?: CallLine }>({ call: num, ...(via ? { via } : {}) }, CALL_MS);
      if (via) lines.current.set(digits10(num), line ?? { held: 'Dispatch couldn\u2019t check which number this contact knows. Not dialed. Try again in a minute.' });
      if (call === 'blocked') setElsewhere(s => new Set([...s, digits10(num)]));
      return call === 'ok' || call === 'blocked' ? call : 'unknown';
    } catch { return 'unknown'; }
  }, []);
  /** Before an import: which of these are on Do Not Call. Throws when it can't tell, so nothing is saved unchecked. */
  const check = useCallback(async (nums: string[]) => (LIVE && nums.length ? blockedOf({ check: nums }) : []), []);
  /** George's Clear in the library: the server looks at the saved lists again, once the change has been saved. */
  const recheck = useCallback((nums: string[]) => { if (LIVE && nums.length) setTimeout(() => void ask({ recheck: nums }).catch(() => {}), 6_000); }, []);
  /** What the last check said about the contact's one number: which carrier to call through, or why not to call. */
  const lineOf = useCallback((num: string) => lines.current.get(digits10(num)), []);
  return { elsewhere, check, recheck, mayPlace, lineOf };
}
