'use client';
// The agent's own email wording (George, 2026-12-21), saved per agent under dispatch-emails-<agent>. See src/email/words.ts.
import { useCallback, useEffect, useState } from 'react';
import { loadState, saveState } from './store';
import { cleanMyEmails, type MyEmails } from '../email/words';

const cache = new Map<string, MyEmails>();
const subs = new Map<string, Set<(t: MyEmails) => void>>();

export function useMyEmails(agent: string) {
  const key = `dispatch-emails-${agent}`;
  const [words, setWords] = useState<MyEmails>(() => cache.get(key) ?? {});
  useEffect(() => {
    let live = true;
    const set = subs.get(key) ?? new Set(); subs.set(key, set);
    const on = (t: MyEmails) => { if (live) setWords(t); }; set.add(on);
    if (cache.has(key)) setWords(cache.get(key)!);
    else loadState<MyEmails>(key).then(v => { const t = cleanMyEmails(v); cache.set(key, t); if (live) setWords(t); }).catch(() => { /* the standard wording */ });
    return () => { live = false; set.delete(on); };
  }, [key]);
  const save = useCallback((t: MyEmails) => {
    const c = cleanMyEmails(t);
    cache.set(key, c); saveState(key, c);
    for (const s of subs.get(key) ?? []) s(c);
  }, [key]);
  return { words, save };
}
