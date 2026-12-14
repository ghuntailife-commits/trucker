// Server side of agent sign-up (src/signup/signup.ts): approve or decline, and George's email.
import { adminDb, teamSettings } from '../live/server';
import { googleToken } from '../coach/filmServer';
import { buildMime } from '../email/mime';
import { SIGNUPS_KEY, agentFor, approveKey, newAgentId, type Signup } from './signup';

type Db = ReturnType<typeof adminDb>;
const SITE = 'https://www.dispatchdialer.com';

export async function getSignup(db: Db, uid: string): Promise<Signup | null> {
  const { data } = await db.from('kv').select('value').eq('key', SIGNUPS_KEY).eq('part', uid).maybeSingle();
  return (data?.value as Signup | undefined) ?? null;
}
export async function putSignup(db: Db, s: Signup) {
  const { error } = await db.from('kv').upsert({ key: SIGNUPS_KEY, part: s.uid, owner: 'george', value: s, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
}
export async function listSignups(db: Db): Promise<Signup[]> {
  const { data } = await db.from('kv').select('value').eq('key', SIGNUPS_KEY);
  return ((data ?? []).map(r => r.value as Signup)).sort((a, b) => b.at - a.at);
}

/** Puts the agent on the sign-in list and the team. Safe to call twice. */
export async function approveSignup(db: Db, uid: string, by: string, lead?: string): Promise<{ ok: true; agentId: string } | { error: string }> {
  const s0 = await getSignup(db, uid);
  const s = s0 && lead ? { ...s0, lead } : s0;
  if (!s) return { error: 'That request is gone.' };
  if (s.status === 'approved' && s.agentId) return { ok: true, agentId: s.agentId };
  const { data: have } = await db.from('people').select('agent_id,email');
  const rows = (have ?? []) as { agent_id: string; email: string | null }[];
  const already = rows.find(r => r.email?.toLowerCase() === s.email);
  const team = await teamSettings(db);
  const id = already?.agent_id ?? newAgentId(s.name, [...rows.map(r => r.agent_id), ...(team?.agents.map(a => a.id) ?? []), 'boss', 'shared', 'george']);
  if (!already) {
    const { error } = await db.from('people').insert({ agent_id: id, name: s.name, email: s.email, role: 'agent', lead_id: s.lead || null, updated_at: new Date().toISOString() });
    if (error) return { error: error.message };
  }
  if (team && !team.agents.some(a => a.id === id)) {
    const { error } = await db.from('kv').update({ value: { ...team, agents: [...team.agents, agentFor(s, id)] }, updated_at: new Date().toISOString() }).eq('key', 'trucker-team-v1').eq('part', 'all');
    if (error) return { error: error.message };
  }
  await db.from('kv').upsert({ key: `dispatch-lic-${id}`, part: 'all', owner: id, value: s.states, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  await putSignup(db, { ...s, status: 'approved', agentId: id, doneAt: Date.now(), doneBy: by });
  return { ok: true, agentId: id };
}

export async function declineSignup(db: Db, uid: string, by: string) {
  const s = await getSignup(db, uid);
  if (s) await putSignup(db, { ...s, status: 'declined', doneAt: Date.now(), doneBy: by });
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Emails George from his own Gmail with an Approve button. Quietly does nothing if his Google isn't connected. */
export async function emailGeorge(db: Db, s: Signup, leadName: string): Promise<boolean> {
  try {
    const token = await googleToken(db, 'george');
    const { data: g } = await db.from('google_tokens').select('email').eq('agent_id', 'george').maybeSingle();
    const to = g?.email as string | undefined;
    if (!token || !to) return false;
    const exp = Math.floor(Date.now() / 1000) + 14 * 86_400;
    const link = `${SITE}/api/signup/approve?uid=${encodeURIComponent(s.uid)}&exp=${exp}&k=${approveKey(s.uid, exp)}`;
    const rows: [string, string][] = [['Name', s.name], ['Email', s.email], ['Cell', s.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')], ['Licensed in', s.states.join(', ')], ['Team', s.team]];
    const html = `<p>${esc(s.name)} asked to join Dispatch.</p><table cellpadding="4">${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>
<p><a href="${link}" style="display:inline-block;background:#1240e0;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Review and approve</a></p>
<p style="color:#666">Or approve in Dispatch: Settings &gt; Agents. Approving turns on Dispatch calling (Telnyx) for them.</p>`;
    const text = `${s.name} asked to join Dispatch.\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReview and approve: ${link}\nOr in Dispatch: Settings > Agents.`;
    const raw = buildMime({ from: `Dispatch <${to}>`, to, subject: `${s.name} asked to join Dispatch`, html, text, inline: [], files: [] });
    const r = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'message/rfc822' }, body: raw });
    return r.ok;
  } catch { return false; }
}
