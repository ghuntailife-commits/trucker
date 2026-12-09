'use client';
// One Dispatch tab at a time per person (George, 2026-12-09: Gracie's appointments kept vanishing). Each open tab
// works from the copy it loaded, so a second tab of the same person's Dispatch kept showing contacts as not called and,
// worse, synced Google Calendar from its old copy (deleting appointments the other tab had just added). Now the newest
// tab wins: older tabs in the same browser stop and show a "Use Dispatch here" screen instead.
import { useEffect, useRef, useState } from 'react';

const CHANNEL = 'dispatch-one-tab';
type Msg = { type: 'hello'; id: string; key: string; at: number };

/** True when another, newer tab of the same Dispatch has taken over in this browser. */
export function useOneTab(key: string | null): { locked: boolean; takeOver: () => void } {
  const [locked, setLocked] = useState(false);
  const id = useRef(Math.random().toString(36).slice(2));
  const ch = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!key || typeof BroadcastChannel === 'undefined') return;
    let c: BroadcastChannel;
    try { c = new BroadcastChannel(CHANNEL); } catch { return; }
    ch.current = c;
    c.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m?.type === 'hello' && m.key === key && m.id !== id.current) setLocked(true);
    };
    c.postMessage({ type: 'hello', id: id.current, key, at: Date.now() } satisfies Msg);
    return () => { c.close(); ch.current = null; };
  }, [key]);
  // Taking over reloads this tab, so it starts from the latest saved copy; the reload says hello and locks the others.
  const takeOver = () => { window.location.reload(); };
  return { locked, takeOver };
}
