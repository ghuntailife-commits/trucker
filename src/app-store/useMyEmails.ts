'use client';
// The agent's own email wording (George, 2026-12-21), saved per agent. How it is kept: src/email/myEmailsStore.ts.
import { useCallback, useEffect, useState } from 'react';
import { loadState, saveStateNow } from './store';
import { loadMyEmails, saveMyEmails } from '../email/myEmailsStore';
import type { MyEmails } from '../email/words';

const cache = new Map<string, MyEmails>();
const subs = new Map<string, Set<(t: MyEmails) => void>>();

export function useMyEmails(agent: string) {
  const [words, setWords] = useState<MyEmails>(() => cache.get(agent) ?? {});
  useEffect(() => {
    let live = true;
    const set = subs.get(agent) ?? new Set(); subs.set(agent, set);
    const on = (t: MyEmails) => { if (live) setWords(t); }; set.add(on);
    if (cache.has(agent)) setWords(cache.get(agent)!);
    else loadMyEmails(agent, loadState).then(t => { cache.set(agent, t); if (live) setWords(t); }).catch(() => { /* the standard wording */ });
    return () => { live = false; set.delete(on); };
  }, [agent]);
  /** Saves what changed since the editor opened. Throws when it couldn't be saved. */
  const save = useCallback(async (next: MyEmails, base: MyEmails) => {
    const t = await saveMyEmails(agent, base, next, loadState, saveStateNow);
    cache.set(agent, t);
    for (const s of subs.get(agent) ?? []) s(t);
  }, [agent]);
  return { words, save };
}
