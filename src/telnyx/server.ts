// Server only: Telnyx's API, checking its webhooks, and the setup Dispatch keeps in kv (George, 2026-11-28).
import type { SupabaseClient } from '@supabase/supabase-js';
import { NAMES, telnyxEnv } from './telnyx';

const API = 'https://api.telnyx.com/v2';

/** Telnyx REST with the team's API key. Throws Telnyx's own error text. */
export async function telnyxApi<T = Record<string, unknown>>(path: string, init: { method?: string; body?: unknown; text?: boolean } = {}): Promise<T> {
  const env = telnyxEnv(); if (!env) throw Object.assign(new Error('Telnyx is not set up on Vercel yet.'), { status: 400 });
  const r = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${env.apiKey}`, Accept: init.text ? 'text/plain, application/json' : 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (init.text && r.ok) return await r.text() as T;
  const j = await r.json().catch(() => ({})) as T & { errors?: { title?: string; detail?: string }[] };
  if (!r.ok) { const e = j.errors?.[0]; throw Object.assign(new Error(e ? `${e.title ?? 'Telnyx error'}${e.detail ? `: ${e.detail}` : ''}` : `Telnyx said ${r.status}`), { status: r.status }); }
  return j;
}

/** A call command (answer, transfer, speak, record_start, hangup…). */
export const callAction = (callControlId: string, action: string, body: Record<string, unknown> = {}) =>
  telnyxApi(`/calls/${encodeURIComponent(callControlId)}/actions/${action}`, { body });

/** Checks a webhook really came from Telnyx (Ed25519 over "timestamp|body", within 5 minutes). */
export async function validTelnyx(body: string, sig: string | null, ts: string | null, publicKey: string, now = Date.now()): Promise<boolean> {
  if (!sig || !ts || !/^\d+$/.test(ts) || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  try {
    const key = await crypto.subtle.importKey('raw', Buffer.from(publicKey, 'base64'), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, Buffer.from(sig, 'base64'), new TextEncoder().encode(`${ts}|${body}`));
  } catch { return false; }
}

/** What "Set up Telnyx" made, kept in kv dispatch-telnyx/setup. */
export interface TelnyxSetup { profileId: string; browserId: string; appId: string; numbers: string[]; at: string; msgProfileId?: string }
export async function readSetup(db: SupabaseClient): Promise<TelnyxSetup | null> {
  const { data, error } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx').eq('part', 'setup').maybeSingle();
  if (error) throw new Error(error.message);   // "couldn't read" must not look like "no Telnyx numbers"
  return (data?.value as TelnyxSetup | undefined) ?? null;
}

/** Each agent's browser phone login at Telnyx (a telephony credential), kept in kv dispatch-telnyx/cred:<agent>. */
export interface AgentCred { id: string; sip: string }
export async function readCred(db: SupabaseClient, agent: string): Promise<AgentCred | null> {
  const { data } = await db.from('kv').select('value').eq('key', 'dispatch-telnyx').eq('part', `cred:${agent}`).maybeSingle();
  return (data?.value as AgentCred | undefined) ?? null;
}
/** The agent's credential, made the first time they start Telnyx calling. */
export async function credFor(db: SupabaseClient, agent: string, setup: TelnyxSetup): Promise<AgentCred> {
  const have = await readCred(db, agent);
  if (have) return have;
  const { data } = await telnyxApi<{ data: { id: string; sip_username: string } }>('/telephony_credentials',
    { body: { connection_id: setup.browserId, name: `dispatch-${agent}`, tag: 'dispatch' } });
  const cred = { id: data.id, sip: data.sip_username };
  const { error } = await db.from('kv').upsert({ key: 'dispatch-telnyx', part: `cred:${agent}`, owner: 'george', value: cred, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(`Could not save your Telnyx phone login: ${error.message}`);
  return cred;
}
/** Which agent a browser login belongs to. */
export async function agentForSip(db: SupabaseClient, sip: string): Promise<string | null> {
  const { data } = await db.from('kv').select('part,value').eq('key', 'dispatch-telnyx').like('part', 'cred:%');
  const row = ((data ?? []) as { part: string; value: AgentCred }[]).find(r => r.value?.sip && r.value.sip === sip);
  return row ? row.part.slice(5) : null;
}

type Named = { id: string; [k: string]: unknown };
const findByName = async (path: string, field: string, name: string): Promise<Named | null> => {
  const { data } = await telnyxApi<{ data: Named[] }>(`${path}?page[size]=250`);
  return (data ?? []).find(x => x[field] === name) ?? null;
};

/** Makes (or brings up to date) everything Dispatch needs at Telnyx, and points every number on the account at it.
 * Safe to run again. Returns what to keep. */
export async function setUpTelnyx(base: string, log: (s: string) => void = () => {}): Promise<TelnyxSetup> {
  const hook = `${base}/api/telnyx/events`;
  // 1. outbound voice profile: US and Canada only, conversational traffic
  const profBody = { name: NAMES.profile, traffic_type: 'conversational', service_plan: 'global', whitelisted_destinations: ['US', 'CA'], enabled: true };
  const prof = await findByName('/outbound_voice_profiles', 'name', NAMES.profile);
  const profileId = prof ? prof.id : (await telnyxApi<{ data: Named }>('/outbound_voice_profiles', { body: profBody })).data.id;
  log(prof ? 'Calling profile found' : 'Calling profile made');
  // 2. the browser phones' connection: calls they start wait ("park") for Dispatch to choose the number and dial
  const browserBody = { connection_name: NAMES.browser, active: true, webhook_event_url: hook, webhook_api_version: '2', sip_uri_calling_preference: 'internal',
    outbound: { call_parking_enabled: true, outbound_voice_profile_id: profileId, localization: 'US' } };
  const br = await findByName('/credential_connections', 'connection_name', NAMES.browser);
  let browserId: string;
  if (br) { await telnyxApi(`/credential_connections/${br.id}`, { method: 'PATCH', body: browserBody }); browserId = br.id; }
  else {
    const pass = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
    browserId = (await telnyxApi<{ data: Named }>('/credential_connections', { body: { ...browserBody, user_name: `dispatch${Date.now().toString(36)}`, password: pass } })).data.id;
  }
  log(br ? 'Browser phone connection updated' : 'Browser phone connection made');
  // 3. the numbers' app: someone calling in is sent to Dispatch, which rings the agent
  const appBody = { application_name: NAMES.numbers, active: true, webhook_event_url: hook, webhook_api_version: '2', outbound: { outbound_voice_profile_id: profileId } };
  const app = await findByName('/call_control_applications', 'application_name', NAMES.numbers);
  const appId = app ? (await telnyxApi(`/call_control_applications/${app.id}`, { method: 'PATCH', body: appBody }), app.id)
    : (await telnyxApi<{ data: Named }>('/call_control_applications', { body: appBody })).data.id;
  log(app ? 'Numbers app updated' : 'Numbers app made');
  // 4. every voice number on the account goes to that app
  const { data: nums } = await telnyxApi<{ data: { id: string; phone_number: string; connection_id?: string | null; status?: string }[] }>('/phone_numbers?page[size]=250');
  const numbers: string[] = [];
  for (const n of nums ?? []) {
    if (n.status && n.status !== 'active') continue;
    if (n.connection_id !== appId) await telnyxApi(`/phone_numbers/${n.id}`, { method: 'PATCH', body: { connection_id: appId } });
    numbers.push(n.phone_number);
  }
  log(`${numbers.length} number${numbers.length === 1 ? '' : 's'} ready`);
  // 5. texting (George, 2026-11-30): a messaging profile sending texts' news to Dispatch, with every number on it.
  // Kept apart so a texting problem never stops calls from being set up.
  let msgProfileId: string | undefined;
  try {
    const msgBody = { name: NAMES.texts, enabled: true, webhook_url: hook, webhook_api_version: '2', whitelisted_destinations: ['US', 'CA'] };
    const mp = await findByName('/messaging_profiles', 'name', NAMES.texts);
    msgProfileId = mp ? (await telnyxApi(`/messaging_profiles/${mp.id}`, { method: 'PATCH', body: msgBody }), mp.id)
      : (await telnyxApi<{ data: Named }>('/messaging_profiles', { body: msgBody })).data.id;
    let moved = 0;
    for (const n of nums ?? []) {
      if (n.status && n.status !== 'active') continue;
      const cur = await telnyxApi<{ data: { messaging_profile_id?: string | null } }>(`/phone_numbers/${n.id}/messaging`).catch(() => null);
      if (cur?.data?.messaging_profile_id === msgProfileId) continue;
      await telnyxApi(`/phone_numbers/${n.id}/messaging`, { method: 'PATCH', body: { messaging_profile_id: msgProfileId } });
      moved++;
    }
    log(`Texting profile ${mp ? 'updated' : 'made'}${moved ? `, ${moved} number${moved === 1 ? '' : 's'} added` : ''}`);
  } catch (e) { log(`Texting not set up yet: ${(e as Error).message}`); }
  return { profileId, browserId, appId, numbers, at: new Date().toISOString(), ...(msgProfileId ? { msgProfileId } : {}) };
}
