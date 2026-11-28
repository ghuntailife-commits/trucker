// Server only: is a failed Dispatch call a bad number, or a Twilio-wide problem (like a $0 balance)? (George, 2026-11-28)
import type { SupabaseClient } from '@supabase/supabase-js';

/** Fewer than 3 Dispatch calls failed across the team in the last 3 minutes. */
export async function notAnOutage(db: SupabaseClient): Promise<boolean> {
  const { data, error } = await db.from('quo_events').select('payload').eq('type', 'call.completed')
    .gte('at', new Date(Date.now() - 3 * 60_000).toISOString()).limit(200);
  if (error) return false;
  const failed = (data ?? []).filter(r => {
    const p = r.payload as { source?: string; data?: { object?: { status?: string } } } | null;
    return p?.source === 'twilio' && p.data?.object?.status === 'failed';
  }).length;
  return failed < 3;
}
