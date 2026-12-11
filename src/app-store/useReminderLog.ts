'use client';
// Which automatic reminders already went out for this agent (kv dispatch-reminders, written by /api/cron/reminders).
// Read every 5 minutes so an appointment can show "Sent" next to each reminder.
import { useEffect, useState } from 'react';
import { LIVE, db } from '../live/supabase';

export function useReminderLog(agent: string, on: boolean): Record<string, number> {
  const [sent, setSent] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!LIVE || !on || !agent) return;
    let live = true;
    const load = () => db().from('kv').select('value').eq('key', 'dispatch-reminders').eq('part', agent).maybeSingle()
      .then(({ data }) => { if (live) setSent(((data?.value ?? {}) as { sent?: Record<string, number> }).sent ?? {}); }, () => { /* keep */ });
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, [agent, on]);
  return sent;
}
