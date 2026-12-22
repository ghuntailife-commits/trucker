// Keeps this screen and the server in step on Do Not Call: tells the server when a number goes on, and learns which of
// this agent's numbers are on it because of someone else's contact or the library. Only numbers go up and come back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Contact } from '../rules/types';
import { LIVE, db } from '../live/supabase';
import { signedInAs } from '../live/kvStore';
import { numbersOn, optOutNumbers } from './optOut';

const SETTLE_MS = 60_000;          // a slip undone within a minute never leaves this screen
const AGAIN_MS = 30 * 60_000;
const NONE: ReadonlySet<string> = new Set();

async function ask(body: { check?: string[]; add?: string[]; recheck?: string[] }): Promise<string[]> {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/optout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})) as { blocked?: string[]; error?: string };
  if (!r.ok || !Array.isArray(j.blocked)) throw new Error(j.error || 'Could not check Do Not Call.');
  return j.blocked;
}

export function useOptOuts(agent: string, contacts: Contact[], ready: boolean) {
  const [elsewhere, setElsewhere] = useState<ReadonlySet<string>>(NONE);
  const now = useRef(contacts); now.current = contacts;
  const sent = useRef<Set<string> | null>(null);
  const on = LIVE && ready;

  const sync = useCallback(async () => {
    const mine = signedInAs() === agent, own = optOutNumbers(now.current, false), before = sent.current;
    // the first time, everything already marked goes up; after that only what changed
    const add = mine ? [...own].filter(n => !before?.has(n)) : [], freed = mine && before ? [...before].filter(n => !own.has(n)) : [];
    const blocked = await ask({ check: now.current.flatMap(numbersOn), ...(add.length ? { add } : {}), ...(freed.length ? { recheck: freed.slice(0, 20) } : {}) });
    sent.current = own;
    setElsewhere(new Set(blocked.filter(n => !own.has(n))));
  }, [agent]);

  useEffect(() => { sent.current = null; setElsewhere(NONE); }, [agent]);
  useEffect(() => {
    if (!on) return;
    // a first try that fails (offline, or the server is still preparing its list) goes again in two minutes
    let retry: ReturnType<typeof setTimeout> | undefined;
    void sync().catch(() => { retry = setTimeout(() => void sync().catch(() => {}), 2 * 60_000); });
    const id = setInterval(() => { if (!document.hidden) void sync().catch(() => {}); }, AGAIN_MS);
    return () => { clearInterval(id); clearTimeout(retry); };
  }, [on, sync]);
  // a new Do Not Call result, or one taken back
  const count = on ? contacts.reduce((n, c) => n + (c.optOut || c.tag.startsWith('EXPLICITLY') ? 1 : 0), 0) : 0;
  useEffect(() => {
    if (!on || !sent.current) return;
    const id = setTimeout(() => void sync().catch(() => {}), SETTLE_MS);
    return () => clearTimeout(id);
  }, [on, count, sync]);

  /** Before an import: which of these are on Do Not Call. Throws when it can't tell, so nothing is saved unchecked. */
  const check = useCallback(async (nums: string[]) => (LIVE && nums.length ? ask({ check: nums }) : []), []);
  /** George's Clear in the library: the server looks at the saved lists again, once the change has been saved. */
  const recheck = useCallback((nums: string[]) => { if (LIVE && nums.length) setTimeout(() => void ask({ recheck: nums }).catch(() => {}), 6_000); }, []);
  return { elsewhere, check, recheck };
}
