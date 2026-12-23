// Hourly and admin-initiated Playbook learning from existing tags only.
import { relevantBook, planBatch, completeFiling, type EventRow } from '../../../../src/quo/learnBatch';
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { LEARN_PROMPT, LEARN_TOOL, applyLearn, emptyPlaybook, learnInput, type Playbook } from '../../../../src/quo/playbook';
import { aiClient } from '../../../../src/ai/spend';
import { learnKnowledge, loadKnowledge } from '../../../../src/coach/knowledgeServer';
import { LEARN_EVERY } from '../../../../src/coach/knowledge';

export const maxDuration = 300;
const key = 'dispatch-team-playbook';
const hour = 3_600_000;

async function learn(manual = false): Promise<Record<string, unknown>> {
  const db = adminDb();
  const { data: saved, error } = await db.from('kv').select('value,updated_at').eq('key', key).eq('part', 'all').maybeSingle();
  if (error) throw error;
  const pb: Playbook = { ...emptyPlaybook(), ...saved?.value };
  const now = Date.now();
  if ((pb.leaseUntil ?? 0) > now) return { error: 'Learning is already running. Check again in a few minutes.' };
  if (!manual && (pb.attempts ?? 0) >= 3) return { error: 'Learning paused after three unsuccessful attempts. Check the batch before retrying manually.' };
  const cp = pb.checkpoint ?? { baseline: pb.watermark, installed: new Date(now).toISOString(),
    stamp: new Date(0).toISOString(), offset: 0, withoutTags: 0, more: false };

  // Read by arrival time so a late Meet import is included even with an old meeting date.
  // Offset applies only to ties at this exact timestamp, kept at database precision.
  const { data, error: readError } = await db.from('quo_events').select('id,at,created_at,type,ai_tags')
    .in('type', ['call.transcript.completed', 'meet.presentation'])
    .or('at.gt.' + new Date(cp.baseline).toISOString() + ',created_at.gte.' + cp.installed)
    .gte('created_at', cp.stamp).lt('created_at', new Date(now - 2 * hour).toISOString())
    .order('created_at').order('id').range(cp.offset, cp.offset + 999);
  if (readError) throw readError;
  const rows = (data ?? []) as EventRow[];
  if (!rows.length && !cp.more && pb.checkpoint) return { ok: true, studied: 0, message: 'No new settled records.' };
  const { calls, checkpoint, units, used } = planBatch(rows, cp, pb.batchLimit);
  checkpoint.more ||= rows.length === 1000;
  const talk = calls.filter(c => c.exchanges.length || c.opener);

  // Consolidate small runs. Flush leftovers every morning or on explicit admin request.
  if (!manual && units && units < 60 && !checkpoint.more && new Date(now).getUTCHours() !== 11)
    return { ok: true, queued: units };

  // Claim this revision before spending. A crashed job releases automatically after maxDuration.
  const attempts = (pb.attempts ?? 0) + 1;
  const claim = { value: { ...pb, attempts, leaseUntil: now + 6 * 60_000 }, updated_at: new Date(now).toISOString() };
  const write = saved ? db.from('kv').update(claim).eq('key', key).eq('part', 'all').eq('updated_at', saved.updated_at)
    : db.from('kv').insert({ key, part: 'all', owner: 'shared', ...claim });
  const { data: lease, error: lockError } = await write.select('updated_at').maybeSingle();
  if (lockError || !lease) return { error: 'Could not claim this batch. Reload the Playbook.' };
  const commit = async (value: Playbook) => {
    const { data: done, error: e } = await db.from('kv').update({ value: { ...value, leaseUntil: 0 },
      updated_at: new Date(Math.max(now+1, Date.now())).toISOString() }).eq('key', key).eq('part', 'all')
      .eq('updated_at', lease.updated_at).select('updated_at').maybeSingle();
    if (e || !done) throw new Error('Playbook changed or save failed. Refresh to check progress.');
  };
  let next = { ...pb };
  if (units) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is missing.');
    const { data: t, error: te } = await db.from('kv').select('value').eq('key', 'dispatch-team-teach').eq('part', 'all').maybeSingle();
    if (te) throw te;
    const input = learnInput(relevantBook(pb, talk), talk, (t?.value?.items ?? []).slice(0, 8));
    const msg = await aiClient('Team Playbook').messages.stream({ model: 'claude-sonnet-5-5', max_tokens: 16000,
      output_config: { effort: 'medium' }, system: LEARN_PROMPT + '\nCall update_playbook once. Include every x and c ID exactly once, even for unused lines. This batch can include historical data.',
      tools: [LEARN_TOOL], tool_choice: { type: 'auto' }, messages: [{ role: 'user', content: input.text }]
    }, { maxRetries: 0, timeout: 220000 }).finalMessage();
    const results = msg.content.filter(b => b.type === 'tool_use' && b.name === LEARN_TOOL.name);
    const out = (results[0] as { input: unknown } | undefined)?.input;
    if (msg.stop_reason === 'max_tokens' || results.length !== 1 || !completeFiling(input, out)) {
      await commit({ ...pb, attempts, batchLimit: Math.max(10, Math.floor((pb.batchLimit ?? 80) / 2)) });
      return { error: 'Incomplete filing. Progress preserved. Next attempt uses a smaller batch.' };
    }
    next = applyLearn(pb, talk, input, out, Date.now());
  }
  next.callsStudied = pb.callsStudied + calls.length;
  next.watermark = Math.max(pb.watermark, ...calls.map(c => c.at));
  next.updatedAt = Date.now();
  next.attempts = 0;
  next.checkpoint = checkpoint;
  next.batchLimit = Math.min(80, (pb.batchLimit ?? 80) + 10);
  await commit(next);
  return { ok: true, studied: calls.length, withoutTags: used - calls.length, units, more: checkpoint.more };
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== 'Bearer ' + secret)
    return NextResponse.json({ error: 'Scheduled learning needs CRON_SECRET.' }, { status: 401 });
  try {
    const r = await learn();
    let knowledge: unknown = 'not due';
    if (new Date().getUTCHours() === 11) {
      const db = adminDb();
      if (process.env.ANTHROPIC_API_KEY && Date.now() - (await loadKnowledge(db)).updatedAt > LEARN_EVERY)
        knowledge = await learnKnowledge(db, aiClient('Team Playbook'));
    }
    return NextResponse.json({ ...r, knowledge }, { status: r.error ? 500 : 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

/** George's "Learn now" on the Coaching tab (admin only). */
export async function POST(req: Request) {
  try {
    const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only George can run the learning by hand.' }, { status: 403 });
    const r = await learn(true);
    return NextResponse.json(r, { status: r.error ? 500 : 200 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
