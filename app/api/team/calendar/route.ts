// Team calendar (George, 2026-12-01): the admin and team leads read their agents' booked appointments and callbacks.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { teamAllowed, teamRows, type TeamRow } from '../../../../src/calendar/team';
import type { Contact } from '../../../../src/rules/types';

export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const u = new URL(req.url);
    const from = Number(u.searchParams.get('from')) || Date.now() - 7 * 86_400_000;
    const to = Math.min(Number(u.searchParams.get('to')) || from + 42 * 86_400_000, from + 60 * 86_400_000);
    const asked = (u.searchParams.get('agents') ?? '').split(',').filter(Boolean).slice(0, 60);
    const team = await teamSettings(db);
    const allowed = teamAllowed({ id: me.agentId, role: me.role }, (team?.agents ?? []) as { id: string; leadId?: string | null; active?: boolean }[], asked);
    if (!allowed.length) return NextResponse.json({ rows: [] });
    const rows: TeamRow[] = [];
    for (const agent of allowed) {
      const { data, error } = await db.from('kv').select('key,part,value').like('key', `dispatch-agent-${agent}%`).like('part', 'c:%');
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (String(r.key).replace(/^dispatch-agent-/, '').replace(/-v\d+$/, '') !== agent) continue;
        rows.push(...teamRows(agent, (Array.isArray(r.value) ? r.value : []) as Contact[], from, to));
      }
    }
    return NextResponse.json({ rows });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
