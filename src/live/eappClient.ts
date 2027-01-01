// Fetches the eApp practice simulator for the signed-in person (app/api/eapp).
import { LIVE, db } from './supabase';

export async function loadEapp(): Promise<{ html: string } | { error: string }> {
  if (!LIVE) return { error: 'eApp Practice opens when you are signed in to Dispatch. It is not part of the demo.' };
  try {
    const { data } = await db().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' };
    const r = await fetch('/api/eapp', { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) return { html: await r.text() };
    const j = await r.json().catch(() => ({})) as { error?: string };
    return { error: j.error ?? `The simulator could not be opened (${r.status}).` };
  } catch { return { error: 'Could not reach Dispatch. Check your internet and try again.' }; }
}
