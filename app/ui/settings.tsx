// Settings (admin only): each agent's goal, Quo and coaching switches, and the calling rules (was the Rules tab).
// Nothing saves until the preview of the changes is confirmed.
'use client';
import { DEFAULT_REMINDERS, REM_KINDS, REM_LABEL, type RemSettings } from '../../src/reminders/plan';
import { parseState } from '../../src/contacts/states';
import { Fragment, useEffect, useState } from 'react';
import { LIVE, db, people, type Person } from '../../src/live/supabase';
import type { Team } from '../../src/app-store/useTeam';
import { agentChanges, managerRow, checkRules, defaultRules, ruleChanges, RULE_LABEL, type AgentSetting, type RuleSettings, type Role } from '../../src/team/agents';
import { Panel } from './charts';
import { Dialog } from './shared';
import { LocalNumbersDialog, NumberUsage } from './localNumbers';
import { TelnyxSetup } from './telnyxSetup';
import { AddAgentDialog } from './addAgent';
import { LicensesDialog } from './library';
import { Signups } from './signups';
import { ClaudeConnector } from './claudeConnector';
import { quoNumbers } from '../../src/team/agents';

const hourOpt = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export function SettingsPage({ t, only }: { t: Team; /** inside Admin: just this part, no page header (George, 2026-12-20) */ only?: 'team' | 'phone' | 'rules' }) {
  const [agents, setAgents] = useState<AgentSetting[]>(() => structuredClone(t.team.agents));
  const [rules, setRules] = useState<RuleSettings>(() => structuredClone(t.team.rules));
  const [hour, setHour] = useState(t.team.coachingHour);
  // Dispatch calling (Twilio): the team's numbers, recording and the recording notice (George, 2026-11-27)
  const [twNums, setTwNums] = useState(t.team.twilioNumbers ?? '');
  const [twRec, setTwRec] = useState(t.team.twilioRecord !== false);
  const [twNotice, setTwNotice] = useState(t.team.twilioNotice !== false);
  const [twCap, setTwCap] = useState(String(t.team.twilioDailyCap ?? 100));
  const [twTx, setTwTx] = useState(t.team.twilioTranscribe !== false);
  const [getNums, setGetNums] = useState(false);
  // which carrier Dispatch calls go through (George, 2026-11-28: Telnyx as the backup to Twilio)
  const [carrier, setCarrier] = useState<'twilio' | 'telnyx'>(t.team.carrier ?? 'twilio');
  const [textCarrier, setTextCarrier] = useState<'twilio' | 'telnyx'>(t.team.textCarrier ?? 'twilio');
  const [rem, setRem] = useState<RemSettings>({ ...DEFAULT_REMINDERS, ...(t.team.autoReminders ?? {}) });
  const remWas: RemSettings = { ...DEFAULT_REMINDERS, ...(t.team.autoReminders ?? {}) };
  // numbers bought from "Get local numbers" are saved straight away (they're already paid for)
  const addNums = (nums: string[]) => setTwNums(cur => {
    const have = new Set(quoNumbers(cur).map(n => n.replace(/\D/g, '').slice(-10)));
    const next = [...quoNumbers(cur), ...nums.filter(n => !have.has(n.replace(/\D/g, '').slice(-10)))].join(', ');
    t.setTeamField({ twilioNumbers: next });
    return next;
  });
  const [review, setReview] = useState(false);
  const [adding, setAdding] = useState(false);
  const [statesFor, setStatesFor] = useState<string | null>(null); // agent id whose licensed states are open (George, 2026-12-22)
  const [tab0, setTab] = useState<'team' | 'phone' | 'rules'>('team');
  const tab = only ?? tab0;   // George 2026-11-28: tidier Settings
  const [goalText, setGoalText] = useState<Record<string, string>>(() => Object.fromEntries(t.team.agents.map(a => [a.id, String(a.goal)])));

  // managers sign in without a row here until POS is turned on for them (George, 2026-12-29)
  const [managers, setManagers] = useState<Person[]>([]);
  useEffect(() => { if (LIVE) people().then(ps => setManagers(ps.filter(p => p.role === 'manager' && p.email))).catch(() => { /* the rest of Settings still works */ }); }, []);
  const noRow = managers.filter(p => !agents.some(a => a.id === p.agent_id));
  const addManager = (p: Person) => { const a = managerRow(p); setAgents(xs => [...xs, a]); setGoalText(g => ({ ...g, [a.id]: String(a.goal) })); };

  const setA = (id: string, ch: Partial<AgentSetting>) => setAgents(xs => xs.map(a => (a.id === id ? { ...a, ...ch } : a)));
  const setR = <K extends keyof RuleSettings>(k: K, v: RuleSettings[K]) => setRules(r => ({ ...r, [k]: v }));
  const num = (s: string) => Number(String(s).replace(/[$,\s%]/g, ''));

  const changes = [...agentChanges(t.team.agents, agents), ...ruleChanges(rules, t.team.rules),
    ...(hour !== t.team.coachingHour ? [`Monday coaching note goes out at ${hourOpt(hour)} (was ${hourOpt(t.team.coachingHour)})`] : []),
    ...(carrier !== (t.team.carrier ?? 'twilio') ? [`Dispatch calls go through ${carrier === 'telnyx' ? 'Telnyx' : 'Twilio'}`] : []),
    ...(textCarrier !== (t.team.textCarrier ?? 'twilio') ? [`Dispatch texts go through ${textCarrier === 'telnyx' ? 'Telnyx' : 'Twilio'}`] : []),
    ...REM_KINDS.filter(k => rem[k] !== remWas[k]).map(k => `Automatic reminder "${REM_LABEL[k]}": ${rem[k] ? 'on' : 'off'}`),
    ...(twNums !== (t.team.twilioNumbers ?? '') ? [`Dispatch calling numbers: ${twNums || '(none)'}`] : []),
    ...(twTx !== (t.team.twilioTranscribe !== false) ? [`Transcribe Dispatch calls: ${twTx ? 'on' : 'off'}`] : []),
    ...(Number(twCap) !== (t.team.twilioDailyCap ?? 100) && Number(twCap) > 0 ? [`Calls per number per day: ${Number(twCap)} (was ${t.team.twilioDailyCap ?? 100})`] : []),
    ...(twRec !== (t.team.twilioRecord !== false) ? [`Record Dispatch calls: ${twRec ? 'on' : 'off'}`] : []),
    ...(twNotice !== (t.team.twilioNotice !== false) ? [`"This call may be recorded" notice: ${twNotice ? 'on' : 'off'}`] : [])];
  const problems = [...checkRules(rules), ...agents.filter(a => !(a.goal > 0)).map(a => `${a.name}'s goal needs a dollar amount.`),
    ...(agents.some(a => a.role === 'admin') ? [] : ['Keep at least one admin, or nobody can open Settings.'])];
  const fromApproved = ruleChanges(rules);

  const save = () => {
    for (const a of agents) { t.addAgent(a); t.setAgent(a.id, a); }
    t.setRules(rules);
    t.setTeamField({ coachingHour: hour, carrier, textCarrier, autoReminders: rem, twilioNumbers: twNums.trim(), twilioRecord: twRec, twilioNotice: twNotice, twilioTranscribe: twTx, ...(Number(twCap) > 0 ? { twilioDailyCap: Math.round(Number(twCap)) } : {}) });
    setReview(false);
  };
  const undoAll = () => { setAgents(structuredClone(t.team.agents)); setRules(structuredClone(t.team.rules)); setHour(t.team.coachingHour);
    setCarrier(t.team.carrier ?? 'twilio'); setTextCarrier(t.team.textCarrier ?? 'twilio'); setRem(remWas); setTwNums(t.team.twilioNumbers ?? ''); setTwRec(t.team.twilioRecord !== false); setTwNotice(t.team.twilioNotice !== false); setTwCap(String(t.team.twilioDailyCap ?? 100)); setTwTx(t.team.twilioTranscribe !== false);
    setGoalText(Object.fromEntries(t.team.agents.map(a => [a.id, String(a.goal)]))); };

  return (
    <div className={only ? 'setpage' : 'respage setpage'}>
      <section className={only ? 'adminbar' : 'hero'}>
        {!only && <div className="title"><div className="eyebrow">Admin</div><h1>Settings</h1></div>}
        <div className="rtools">
          <button className="btn" disabled={!changes.length} onClick={undoAll}>Discard changes</button>
          <button className="btn primary" disabled={!changes.length} onClick={() => setReview(true)}>Review {changes.length || ''} change{changes.length === 1 ? '' : 's'}</button>
        </div>
      </section>
      <div className="rgrid">
        {!only && <div className="settabs seg" role="tablist" aria-label="Settings">
          {([['team', 'Team'], ['phone', 'Calling & texting'], ['rules', 'Dialing rules']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </div>}
        {tab === 'team' && <>
        {LIVE && <Signups onApproved={a => { t.addAgent(a); setAgents(xs => (xs.some(x => x.id === a.id) ? xs : [...xs, a])); setGoalText(g => ({ ...g, [a.id]: String(a.goal) })); }} />}
        <Panel span={4} title="Agents" meta={<button className="btn sm" disabled={!LIVE} onClick={() => setAdding(true)}>Add agent</button>}>
          <div className="tscroll">
            <table className="rt settable">
              <thead><tr><th>Agent</th><th>Role</th><th>Under</th><th>Licensed states</th><th>Monthly goal</th><th>Monday note</th><th title="Existing policyholders (POS) from Impact: their own page and dialer deck">POS</th></tr></thead>
              <tbody>
                {agents.map(a => (
                  <tr key={a.id}>
                    <td><b>{a.name}</b><small className="muted"> · {a.team}</small></td>
                    <td>{a.role === 'admin' || a.role === 'manager' ? <b className="muted">{a.role === 'admin' ? 'Admin' : 'Manager'}</b> : <select value={a.role} onChange={e => setA(a.id, { role: e.target.value as Role })} aria-label={`${a.name} role`}>
                      <option value="lead">Team lead: sees their agents</option><option value="agent">Agent: own contacts</option></select>}</td>
                    <td>{a.role === 'admin' || a.role === 'manager' ? <span className="muted">—</span> : <select value={a.leadId ?? ''} onChange={e => setA(a.id, { leadId: e.target.value || null })} aria-label={`Who ${a.name} is under`}>
                      <option value="">Nobody</option>{agents.filter(x => x.id !== a.id && (x.role === 'admin' || x.role === 'lead')).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</td>
                    <td className="states" title={a.states.join(', ')}><button className="linkish stedit" onClick={() => setStatesFor(a.id)} aria-label={`Edit ${a.name}'s licensed states`}>
                      {a.states.map(st => parseState(st)?.abbr ?? st).join(', ') || <span className="muted">Not set</span>} <span className="muted">✎</span></button></td>
                    <td><input className="money" inputMode="decimal" value={goalText[a.id] ?? ''} aria-label={`${a.name} monthly goal`}
                      onChange={e => { setGoalText(g => ({ ...g, [a.id]: e.target.value })); const n = num(e.target.value); setA(a.id, { goal: n > 0 ? Math.round(n) : 0 }); }} /></td>
                    <td><Toggle on={a.coaching} label={`Monday note for ${a.name}`} onChange={v => setA(a.id, { coaching: v })} /></td>
                    <td><Toggle on={!!a.pos} label={`POS policyholders for ${a.name}`} onChange={v => setA(a.id, { pos: v })} /></td>
                  </tr>
                ))}
                {noRow.map(p => <tr key={p.agent_id}><td><b>{p.name}</b></td><td><b className="muted">Manager</b></td><td colSpan={4} className="muted">Team page and View as</td>
                  <td><Toggle on={false} label={`POS policyholders for ${p.name}`} onChange={() => addManager(p)} /></td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="hint">You are the only admin. A team lead sees their own agents on the Team page; nobody but you sees the contact library. The boss signs in with results-only access. Quo needs each agent&rsquo;s Quo API key, which goes into the server&rsquo;s locked settings at go-live, never into this page.</p>
        </Panel>

        {LIVE && <SignInEmails />}
        </>}
        {tab === 'phone' && <>
        <Panel span={4} title="Calling and texting" meta="Per agent: Quo, Dispatch calling, Dispatch texting and picture texts">
          <div className="tscroll">
            <table className="rt settable">
              <thead><tr><th>Agent</th><th>Quo</th><th>Quo number</th><th title="Calls through Dispatch itself (Twilio)">Dispatch calling</th><th title="Which carrier this agent's Dispatch calls use. Team default follows the switch below.">Calls go through</th><th title="Incoming calls for this agent ring this phone. Twilio numbers ring Dispatch and this phone together; Telnyx numbers ring this phone.">Forward incoming calls to</th><th title="Texts from Dispatch's local numbers instead of Quo; replies come into Dispatch">Dispatch texting</th><th title="Pictures in Dispatch texts, like a business card (about 3 cents each instead of about 1 cent)">Picture texts</th><th title="Dispatch texts this agent's booked contacts their appointment reminders on its own, with the agent's own wording from My texts">Auto reminders</th></tr></thead>
              <tbody>
                {agents.map(a => (
                  <tr key={a.id}>
                    <td><b>{a.name}</b><small className="muted"> · {a.team}</small></td>
                    <td><Toggle on={a.quo} label={`Quo for ${a.name}`} onChange={v => setA(a.id, { quo: v })} /></td>
                    <td><input placeholder={a.quo ? 'One or more, with commas' : '—'} disabled={!a.quo} value={a.quoNumber} aria-label={`${a.name} Quo number`}
                      onChange={e => setA(a.id, { quoNumber: e.target.value })} /></td>
                    <td><Toggle on={!!a.twilio} label={`Dispatch calling for ${a.name}`} onChange={v => setA(a.id, { twilio: v })} /></td>
                    <td>{a.twilio ? <select value={a.carrier ?? ''} aria-label={`Calls go through for ${a.name}`} onChange={e => setA(a.id, { carrier: (e.target.value || undefined) as 'twilio' | 'telnyx' | undefined })}>
                      <option value="">Team ({(t.team.carrier ?? 'twilio') === 'telnyx' ? 'Telnyx' : 'Twilio'})</option><option value="twilio">Twilio</option><option value="telnyx">Telnyx</option></select>
                      : <span className="muted">—</span>}</td>
                    <td>{a.twilio ? <input placeholder="Cell number (optional)" value={a.forwardTo ?? ''} aria-label={`Forward ${a.name}'s incoming calls to`} style={{ maxWidth: 150 }}
                      onChange={e => setA(a.id, { forwardTo: e.target.value.replace(/[^\d+()\- ]/g, '').slice(0, 20) || undefined })} /> : <span className="muted">—</span>}</td>
                    <td><Toggle on={!!a.twilioText} label={`Dispatch texting for ${a.name}`} onChange={v => setA(a.id, { twilioText: v })} /></td>
                    <td>{a.twilioText ? <Toggle on={!!a.twilioMms} label={`Picture texts for ${a.name}`} onChange={v => setA(a.id, { twilioMms: v })} /> : <span className="muted" title="Turn on Dispatch texting first">—</span>}</td>
                    <td>{a.twilioText ? <Toggle on={!!a.autoRemind} label={`Automatic reminders for ${a.name}`} onChange={v => setA(a.id, { autoRemind: v })} /> : <span className="muted" title="Turn on Dispatch texting first">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel span={4} title="Automatic appointment reminders" meta="Texts booked contacts on their own, from Dispatch texting. Turn it on per agent in the table above.">
          <div className="setform">
            {REM_KINDS.map(k => <Fragment key={k}><label>{REM_LABEL[k]}</label><Toggle on={rem[k]} label={REM_LABEL[k]} onChange={v => setRem(r => ({ ...r, [k]: v }))} /></Fragment>)}
            <p className="hint">Each agent&rsquo;s own wording from My texts (Night-before reminder, Morning reminder, 1 hour before), with the time on the contact&rsquo;s clock. Texts only go out 8 AM to 9 PM their time, never twice, and not right after booking (the booking text covers it). Contacts who already confirmed skip the night and morning ones. Replies come into the Phone tab.</p>
          </div>
        </Panel>

        <ClaudeConnector agents={agents} me={t.person?.agent_id ?? 'george'} />

        <Panel span={4} title="Dispatch calling" meta="Calls inside Dispatch through Twilio or Telnyx. Turn it on per agent in the table above.">
          <div className="setform">
            <label>Calls go through</label>
            <select value={carrier} onChange={e => setCarrier(e.target.value as 'twilio' | 'telnyx')} aria-label="Calls go through" style={{ maxWidth: 200 }}>
              <option value="twilio">Twilio</option>
              <option value="telnyx">Telnyx (backup)</option>
            </select>
            <p className="hint">Everyone with Dispatch calling switches together, so change it between calls.</p>
            <label>Texts go through</label>
            <select value={textCarrier} onChange={e => setTextCarrier(e.target.value as 'twilio' | 'telnyx')} aria-label="Texts go through" style={{ maxWidth: 200 }}>
              <option value="twilio">Twilio</option>
              <option value="telnyx">Telnyx</option>
            </select>
            <p className="hint">Telnyx texts only deliver once Telnyx approves your texting registration (Messaging &gt; 10DLC in the Telnyx portal). Press Set up again after it&rsquo;s approved. Picture texts stay on Twilio.</p>
            <label>Telnyx</label>
            <TelnyxSetup agents={t.team.agents} />
            <label>Team numbers (Twilio)</label>
            <input placeholder="+13055550100, +16155550100" value={twNums} onChange={e => setTwNums(e.target.value)} aria-label="Team Twilio numbers" />
            <p className="hint">Each call goes out from a number with the contact&rsquo;s area code, else their state, else their time zone, else the first one. Someone calling one back rings the agent who called them last.</p>
            <button className="btn sm" onClick={() => setGetNums(true)}>Get local numbers…</button>
            <label>Calls per number a day</label>
            <input inputMode="numeric" value={twCap} onChange={e => setTwCap(e.target.value.replace(/\D/g, ''))} aria-label="Calls per number per day" style={{ maxWidth: 90 }} />
            <p className="hint">Spam watch: a number that reaches this many calls in a day rests until tomorrow, and calls go out from the next-best number.</p>
            <NumberUsage cap={Number(twCap) || 100} />
            <label>Record calls</label>
            <Toggle on={twRec} label="Record Dispatch calls" onChange={setTwRec} />
            <label>Tell them first</label>
            <Toggle on={twNotice} label="Play This call may be recorded" onChange={setTwNotice} />
            <p className="hint">When on, the contact hears &ldquo;This call may be recorded&rdquo; as they pick up. Some states require both sides to agree to recording.</p>
            <label>Transcribe calls</label>
            <Toggle on={twTx} label="Transcribe Dispatch calls" onChange={setTwTx} />
            <p className="hint">Recorded calls of 5 seconds or more are transcribed by Twilio, then Claude writes the call notes and coaching tags, as for Quo calls. About a minute after the call.</p>
          </div>
        </Panel>

        <Panel span={4} title="Quo connection" meta="Built in for George and Gracie">
          <div className="quoset">
            <div><b>Calls</b><p className="hint">The Call button dials through the Quo app. When a call ends, Quo tells the dialer, and the talk time is saved on the contact.</p></div>
            <div><b>Texts</b><p className="hint">Reminders and confirmations go out from the agent&rsquo;s Quo number, from the dialer, always with a preview first. Replies land on the contact&rsquo;s notes.</p></div>
            <div><b>Status</b><p className="hint"><span className="spill amber">Not connected yet</span> At go-live: each agent&rsquo;s API key and number, and the event link set up in Quo.</p></div>
          </div>
        </Panel>
        </>}
        {tab === 'rules' && <>
        <Panel span={2} title="Who gets called, and when" meta={fromApproved.length ? `${fromApproved.length} different from the approved settings` : 'Approved settings'}>
          <div className="setform">
            <label>{RULE_LABEL.retryDays}</label>
            <div className="days8">
              {rules.retryDays.map((v, i) => (
                <span key={i}><small>{i === 7 ? '8+' : i + 1}</small>
                  <input inputMode="numeric" value={v} aria-label={`Days after dial ${i + 1}`} onChange={e => {
                    const r = [...rules.retryDays]; r[i] = Math.round(num(e.target.value)) || 0; setR('retryDays', r); }} /></span>
              ))}
            </div>
            <Field label={RULE_LABEL.restDays} unit="days" v={rules.restDays} on={n => setR('restDays', n)} />
            <Field label={RULE_LABEL.backupDials} unit="dials" v={rules.backupDials} on={n => setR('backupDials', n)} />
            <Field label={RULE_LABEL.callbackTries} unit="tries" v={rules.callbackTries} on={n => setR('callbackTries', n)} />
            <Field label={RULE_LABEL.noShowTries} unit="tries" v={rules.noShowTries} on={n => setR('noShowTries', n)} />
            <Field label={RULE_LABEL.listSize} unit="contacts" v={rules.listSize} on={n => setR('listSize', n)} />
          </div>
        </Panel>

        <Panel span={2} title="Time of day and appointments">
          <div className="setform">
            <label>{RULE_LABEL.freshShareByBlock}</label>
            <div className="days8 b4">
              {(['Before 12', '12–3', '3–6', 'After 6'] as const).map((l, i) => (
                <span key={l}><small>{l}</small>
                  <input inputMode="numeric" disabled={!rules.freshShareByBlock} value={rules.freshShareByBlock ? Math.round(rules.freshShareByBlock[i] * 100) : ''}
                    aria-label={`Fresh share ${l}`} onChange={e => { const b = [...(rules.freshShareByBlock ?? [0.25, 0.25, 0.2, 0.1])] as [number, number, number, number];
                      b[i] = Math.max(0, Math.min(100, num(e.target.value))) / 100; setR('freshShareByBlock', b); }} />%</span>
              ))}
            </div>
            <p className="hint">The share of each hour&rsquo;s calls that go to fresh contacts. The rest go to retries and callbacks, which reach more people.</p>
            <div className="frow"><label>{RULE_LABEL.pmStartHour}</label>
              <select value={rules.pmStartHour} onChange={e => setR('pmStartHour', Number(e.target.value))}>
                {[12, 13, 14, 15, 16, 17].map(h => <option key={h} value={h}>{hourOpt(h)}</option>)}</select></div>
            <div className="frow"><label>{RULE_LABEL.autoPmRetry}</label><Toggle on={rules.autoPmRetry} label="Afternoon retry" onChange={v => setR('autoPmRetry', v)} /></div>
            <div className="frow"><label>{RULE_LABEL.confirmMorningOf}</label><Toggle on={rules.confirmMorningOf} label="Morning-of confirm" onChange={v => setR('confirmMorningOf', v)} /></div>
            <Field label={RULE_LABEL.apptSoonHours} unit="hours" v={rules.apptSoonHours} on={n => setR('apptSoonHours', n)} />
            <div className="frow"><label>Monday coaching note goes out at</label>
              <select value={hour} onChange={e => setHour(Number(e.target.value))}>{[6, 7, 8, 9, 10].map(h => <option key={h} value={h}>{hourOpt(h)} ET</option>)}</select></div>
            <button className="linkish" disabled={!fromApproved.length} onClick={() => setRules(defaultRules())}>Put back the approved settings</button>
          </div>
        </Panel>
        </>}
      </div>

      {statesFor && (() => { const a = agents.find(x => x.id === statesFor); return a ? <LicensesDialog who={a.name} states={a.states}
        onSave={v => setA(a.id, { states: v })} onClose={() => setStatesFor(null)} /> : null; })()}
      {adding && <AddAgentDialog agents={agents} onClose={() => setAdding(false)} onAdded={a => {
        t.addAgent(a); setAgents(xs => [...xs, a]); setGoalText(g => ({ ...g, [a.id]: String(a.goal) }));
      }} />}
      {getNums && <LocalNumbersDialog owned={twNums} onAdded={addNums} onClose={() => setGetNums(false)} />}

      {review && (
        <Dialog title="Save these changes?" onClose={() => setReview(false)}>
          <ul className="changes">{changes.map(c => <li key={c}>{c}</li>)}</ul>
          {problems.length > 0 && <div className="warnbox">{problems.map(p => <p key={p}>{p}</p>)}</div>}
          {!problems.length && changes.some(c => /^(Days|Rest|Dials|Callback|No-show|Today|Fresh|Afternoon|Morning|Second|Warn)/.test(c)) &&
            <p className="hint">Rule changes apply to everyone&rsquo;s Today list from the next re-sort.</p>}
          <div className="bar">
            <button className="btn" onClick={() => setReview(false)}>Keep editing</button>
            <button className="btn primary" disabled={problems.length > 0} onClick={save}>Save</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Field({ label, unit, v, on }: { label: string; unit: string; v: number; on: (n: number) => void }) {
  return (
    <div className="frow"><label>{label}</label>
      <span className="unit"><input inputMode="numeric" value={v} aria-label={label} onChange={e => on(Math.round(Number(e.target.value.replace(/\D/g, ''))) || 0)} /> {unit}</span>
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`tog ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

/** Each agent's sign-in email (George, 2026-11-27: Ayden signs in with iCloud). Only an email listed here can sign in. */
function SignInEmails() {
  const [rows, setRows] = useState<Person[] | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { people().then(setRows).catch(() => setRows([])); }, []);
  if (!rows) return null;
  const val = (p: Person) => edit[p.agent_id] ?? p.email ?? '';
  const ok = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const save = async (p: Person) => {
    const email = val(p).trim().toLowerCase();
    const other = rows!.find(x => x.agent_id !== p.agent_id && (x.email ?? '').toLowerCase() === email);
    if (other) { setAsk(null); return setMsg(`Not saved: ${email} already signs in as ${other.name}.`); }
    const { error } = await db().from('people').update({ email }).eq('agent_id', p.agent_id);
    setAsk(null);
    if (error) return setMsg(`Not saved: ${error.message}`);
    setRows(r => r!.map(x => x.agent_id === p.agent_id ? { ...x, email } : x));
    setEdit(e => { const n = { ...e }; delete n[p.agent_id]; return n; });
    setMsg(`${p.name} can now sign in with ${email}.`);
  };
  return <Panel span={4} title="Sign-in emails" meta="Only these emails can open Dispatch. Gmail, iCloud, Outlook all work.">
    <div className="tscroll"><table className="rt settable"><thead><tr><th>Agent</th><th>Email they sign in with</th><th /></tr></thead><tbody>
      {[...rows].sort((a, b) => a.name.localeCompare(b.name)).map(p => { const v = val(p).trim(), changed = v.toLowerCase() !== (p.email ?? '').toLowerCase();
        return <tr key={p.agent_id}>
          <td><b>{p.name}</b></td>
          <td><input type="email" value={val(p)} placeholder="name@icloud.com" aria-label={`${p.name} sign-in email`} onChange={e => setEdit(x => ({ ...x, [p.agent_id]: e.target.value }))} /></td>
          <td>{changed && (ask === p.agent_id
            ? <span>Change {p.name} from {p.email || '(none)'} to <b>{v.toLowerCase()}</b>? <button className="btn sm primary" onClick={() => save(p)}>Yes, save</button> <button className="linkish" onClick={() => setAsk(null)}>Cancel</button></span>
            : <button className="btn sm" disabled={!ok(v)} onClick={() => setAsk(p.agent_id)}>Save</button>)}</td>
        </tr>; })}
    </tbody></table></div>
    {msg && <p className="hint">{msg}</p>}
  </Panel>;
}
