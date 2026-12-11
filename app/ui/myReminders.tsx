'use client';
// "My reminders" (George, 2026-12-11): each agent sets up their automatic appointment reminder texts once and can
// change them any time: which reminders go out and when, who gets each one (truckers, Hardcards, one list), and
// several versions of each text so contacts don't all get the same words. The server sends them (src/reminders/plan.ts).
import { useState } from 'react';
import { TextCost } from './quo';
import { Toggle } from './settings';
import { Dialog, TZ, TZ_ABBR } from './shared';
import { TEXT_FIELDS, renderText, plainText, type MyTexts } from '../../src/quo/quo';
import { FOR_LABEL, QUIET_END, QUIET_START, defaultSetup, georgeSet, planFor, startSetup, type RemFor, type RemRule, type RemSetup, type RemSettings, type RemWhen } from '../../src/reminders/plan';

const SAMPLES = {
  trucker: { first: 'Jordan', last: 'Sample', company: 'UPS' },
  hardcard: { first: 'Casey', last: 'Example', company: 'Teamsters Local 89' },
};
const FILL = { tz: 'CT', time: '7:00 PM', day: 'Tuesday', when: 'Tuesday, 12/15, 7:00 PM' };

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fromHhmm = (v: string) => { const [h, m] = v.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const clock = (m: number) => { const h = Math.floor(m / 60), mi = m % 60; return `${h % 12 || 12}${mi ? ':' + String(mi).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const quiet = (m: number) => m < QUIET_START * 60 || m >= QUIET_END * 60;

export function whenText(w: RemWhen): string {
  if (w.kind === 'booked') return 'Right after booking';
  if (w.kind === 'dayBefore') return `Day before at ${clock(w.at)}`;
  if (w.kind === 'sameDay') return `Same day at ${clock(w.at)}${w.ifAfter != null ? ` (appointments ${clock(w.ifAfter)} or later)` : ''}`;
  return w.mins % 60 === 0 ? `${w.mins / 60} hour${w.mins === 60 ? '' : 's'} before` : `${w.mins} minutes before`;
}

export function MyRemindersDialog({ agentId, agentName, texts, teamOn, turnedOn, lists, onSave, onClose }: { agentId?: string; agentName: string; texts: MyTexts; teamOn?: Partial<RemSettings>;
  /** Whether automatic reminders are switched on for this agent in Settings (admin). */ turnedOn: boolean; lists: string[]; onSave: (t: MyTexts) => void; onClose: () => void }) {
  const [setup, setSetup] = useState<RemSetup>(() => {
    const d = defaultSetup(teamOn, texts), x = structuredClone(texts.reminders ?? startSetup(agentId, teamOn, texts));
    // set up before "right after booking" existed: offer it (off) at the top
    if (!x.rules.some(r => r.when.kind === 'booked')) x.rules.unshift(d.rules.find(r => r.when.kind === 'booked')!);
    return x;
  });
  const [sel, setSel] = useState(setup.rules[0]?.id ?? '');
  const [focus, setFocus] = useState(0);
  const [sample, setSample] = useState<'trucker' | 'hardcard'>('trucker');
  const r = setup.rules.find(x => x.id === sel);
  const upd = (p: Partial<RemRule>) => setSetup(s => ({ ...s, rules: s.rules.map(x => (x.id === sel ? { ...x, ...p } : x)) }));
  const setText = (i: number, v: string) => r && upd({ texts: r.texts.map((t, j) => (j === i ? v : t)) });
  const add = (from?: RemRule) => {
    const id = `r-${Date.now().toString(36)}`;
    const n: RemRule = from ? { ...structuredClone(from), id, name: `${from.name} (copy)` }
      : { id, name: 'New reminder', on: true, when: { kind: 'before', mins: 120 }, for: 'all', texts: ['Hi {first}, this is {agent}. Talking with you at {time} {tz} today.'] };
    setSetup(s => ({ ...s, rules: [...s.rules, n] })); setSel(id); setFocus(0);
  };
  const remove = () => { setSetup(s => ({ ...s, rules: s.rules.filter(x => x.id !== sel) })); setSel(setup.rules.find(x => x.id !== sel)?.id ?? ''); };
  const insert = (f: string) => { if (!r) return; const cur = r.texts[focus] ?? ''; setText(focus, `${cur}${cur.endsWith(' ') || !cur ? '' : ' '}{${f}}`); };
  const save = () => {
    const rules = setup.rules.map(x => ({ ...x, name: x.name.trim() || 'Reminder', texts: x.texts.map(t => t.trim()).filter(Boolean) }));
    onSave({ ...texts, reminders: { ...setup, rules } }); onClose();
  };
  const fors: RemFor[] = ['all', 'truckers', 'hardcards', ...lists.filter(l => l !== 'Hardcards').map(l => `list:${l}` as RemFor)];
  const whenAt = r && (r.when.kind === 'dayBefore' || r.when.kind === 'sameDay') ? r.when.at : null;
  return <Dialog title="My reminders" onClose={onClose} wide>
    <div className={`rembar ${turnedOn && !setup.paused ? 'on' : ''}`}>
      <Toggle on={!setup.paused} onChange={v => setSetup(s => ({ ...s, paused: !v }))} label="Send my automatic reminders" /><b>Send my automatic reminders</b>
      <span className="hint">{!turnedOn ? 'Automatic reminders aren’t switched on for you yet (Settings, admin). You can set them up now and they start once they are.'
        : setup.paused ? 'Paused: nothing goes out until you turn this back on.' : 'On: booked contacts get these texts from your Dispatch number. Replies come into the Phone tab.'}</span>
    </div>
    <div className="mytexts">
      <div className="mtlist">
        <div className="eyebrow">Reminders</div>
        {setup.rules.map(x => <button key={x.id} className={`mtitem ${sel === x.id ? 'on' : ''} ${x.on ? '' : 'off'}`} onClick={() => { setSel(x.id); setFocus(0); }}>
          <b>{x.name}</b><small>{x.on ? whenText(x.when) : 'Off'} · {FOR_LABEL(x.for)}{x.ifConfirmed ? (x.ifConfirmed === 'yes' ? ' · confirmed' : ' · not confirmed') : ''} · {x.texts.length} version{x.texts.length === 1 ? '' : 's'}</small></button>)}
        <button className="btn sm" onClick={() => add()}>+ New reminder</button>
        <p className="hint">Texts go out 8 AM to 9 PM on the contact’s clock, never twice, and not right after booking. One text per contact at a time.</p>
      </div>
      {r ? <div className="mtedit">
        <div className="remhead">
          <input className="remname" value={r.name} onChange={e => upd({ name: e.target.value })} aria-label="Reminder name" />
          <Toggle on={r.on} onChange={v => upd({ on: v })} label={r.on ? 'On' : 'Off'} />
        </div>
        <div className="remgrid">
          <label><span>When</span>
            <select value={r.when.kind} onChange={e => {
              const k = e.target.value as RemWhen['kind'];
              upd({ when: k === 'booked' ? { kind: 'booked' } : k === 'before' ? { kind: 'before', mins: 60 } : k === 'sameDay' ? { kind: 'sameDay', at: 9 * 60 } : { kind: 'dayBefore', at: 18 * 60 } });
            }}>
              <option value="booked">Right after booking</option>
              <option value="dayBefore">The day before, at</option>
              <option value="sameDay">The same day, at</option>
              <option value="before">A set time before</option>
            </select></label>
          {whenAt != null && <label><span>Time (their clock)</span><input type="time" value={hhmm(whenAt)} step={900}
            onChange={e => upd({ when: { ...(r.when as { kind: 'dayBefore' | 'sameDay'; at: number }), at: fromHhmm(e.target.value) } })} /></label>}
          {r.when.kind === 'before' && <label><span>How long before</span>
            <select value={r.when.mins} onChange={e => upd({ when: { kind: 'before', mins: +e.target.value } })}>
              {[15, 30, 45, 60, 90, 120, 180, 240].map(m => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`}</option>)}
            </select></label>}
          {r.when.kind === 'sameDay' && <label><span>Only for appointments at</span>
            <select value={r.when.ifAfter ?? ''} onChange={e => upd({ when: { ...(r.when as { kind: 'sameDay'; at: number }), ifAfter: e.target.value === '' ? undefined : +e.target.value } })}>
              <option value="">Any time</option>
              {[570, 600, 660, 720, 780, 840, 900, 960, 1020, 1080].map(m => <option key={m} value={m}>{clock(m)} or later</option>)}
            </select></label>}
          <label><span>Only if they</span>
            <select value={r.ifConfirmed ?? ''} onChange={e => upd({ ifConfirmed: (e.target.value || undefined) as RemRule['ifConfirmed'] })}>
              <option value="">Either way</option><option value="yes">Have confirmed</option><option value="no">Haven’t confirmed yet</option>
            </select></label>
          <label><span>Who gets it</span>
            <select value={r.for} onChange={e => upd({ for: e.target.value as RemFor })}>
              {fors.map(f => <option key={f} value={f}>{FOR_LABEL(f)}{f === 'truckers' ? ' (every state list)' : ''}</option>)}
            </select></label>
        </div>
        {whenAt != null && quiet(whenAt) && <p className="hint warn">Texts only go out 8 AM to 9 PM their time, so this one would never send. Pick a time in that window.</p>}
        {r.when.kind === 'booked' && <p className="hint">Goes out within a minute of booking, in place of the confirmation you’d send by hand. Booked after 9 PM their time, it goes out at 8 AM.</p>}
        {(r.when.kind === 'dayBefore' || r.when.kind === 'sameDay') && <label className="chk"><input type="checkbox" checked={!!r.skipConfirmed} onChange={e => upd({ skipConfirmed: e.target.checked })} /> Skip it when they already confirmed</label>}

        <div className="remvars">
          <div className="eyebrow">What it says · {r.texts.length} version{r.texts.length === 1 ? '' : 's'}{r.texts.length > 1 ? ', each contact gets one of them' : ''}</div>
          {r.texts.map((t, i) => {
            const prev = renderText(t, SAMPLES[sample], { agent: agentName, ...FILL });
            return <div key={i} className={`remvar ${focus === i ? 'on' : ''}`}>
              <div className="remvarhead"><b>Version {i + 1}</b>
                {r.texts.length > 1 && <button className="linkish danger" onClick={() => { upd({ texts: r.texts.filter((_, j) => j !== i) }); setFocus(0); }}>Remove</button>}</div>
              <textarea rows={4} value={t} onFocus={() => setFocus(i)} onChange={e => setText(i, e.target.value)} aria-label={`Version ${i + 1}`} />
              <div className="bubble">{prev || <span className="hint">Write the text</span>}</div>
              <p className="hint"><TextCost text={prev} onFix={() => setText(i, plainText(t))} /></p>
            </div>;
          })}
          <div className="chips">
            <button className="btn sm" onClick={() => { upd({ texts: [...r.texts, r.texts[r.texts.length - 1] ?? ''] }); setFocus(r.texts.length); }}>+ Add a version</button>
            <span className="hint">Add to version {focus + 1}:</span>{TEXT_FIELDS.map(f => <button key={f} className="chip" onClick={() => insert(f)}>{`{${f}}`}</button>)}
          </div>
          <div className="chips"><span className="hint">Example for</span>
            <div className="seg mini"><button className={sample === 'trucker' ? 'on' : ''} onClick={() => setSample('trucker')}>a trucker</button>
              <button className={sample === 'hardcard' ? 'on' : ''} onClick={() => setSample('hardcard')}>a Hardcard</button></div>
            <span className="hint">at {FILL.time} {FILL.tz}</span></div>
        </div>
        <div className="bar"><span className="muted" />
          <button className="linkish" onClick={() => add(r)}>Duplicate (e.g. a Hardcards version)</button>
          <button className="linkish danger" onClick={remove}>Delete this reminder</button>
        </div>
      </div> : <div className="mtedit"><p className="hint">No reminders. Add one on the left.</p></div>}
    </div>
    <div className="bar">
      <button className="linkish" onClick={() => { const d = defaultSetup(teamOn, texts); setSetup(s => ({ ...d, paused: s.paused })); setSel(d.rules[0].id); }}>Start over from the basic set</button>
      <button className="linkish" onClick={() => { const g = georgeSet(); setSetup(s => ({ ...g, paused: s.paused })); setSel(g.rules[0].id); }}>Start from George’s texts</button>
      <span className="muted" />
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={save}>Save my reminders</button>
    </div>
  </Dialog>;
}

/** On a booked appointment: what the contact will get and when, Sent marks, and an on/off for this appointment. */
export function ApptReminders({ c, rules, agentName, sent, live, now, onOff, onSetup }: { c: import('../../src/rules/types').Contact; rules: RemRule[]; agentName: string;
  sent: Record<string, number>; /** reminders are switched on and not paused */ live: boolean; now: number; onOff: (off: boolean) => void; onSetup: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const plan = planFor(c, rules, agentName);
  const off = c.remOffAt != null && c.remOffAt === c.callAt;
  const at = (ms: number) => `${new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(ms)} ${TZ_ABBR}`;
  return <div className={`apptrem ${off || !live ? 'off' : ''}`}>
    <div className="remvarhead"><span className="eyebrow">Auto reminders</span>
      {live && <span className="remtog"><Toggle on={!off} onChange={v => onOff(!v)} label="Reminders for this appointment" /><small>{off ? 'Off for this one' : 'On'}</small></span>}
      <button className="linkish" onClick={onSetup}>{live ? 'Edit my reminders' : 'Set up'}</button></div>
    {!live ? <p className="hint">Automatic reminders aren’t on for you. Set them up in My reminders.</p>
      : !(c.phone || c.backup) ? <p className="hint">No number, so no reminders.</p>
      : !plan.length ? <p className="hint">None of your reminders fit this appointment.</p>
      : <ul className="remplan">{plan.map(p => {
        const s = sent[p.key];
        const state = s > 0 ? 'Sent ✓' : s < 0 ? 'Didn’t send' : off ? 'Off' : p.skip ? `Won’t send: ${p.skip}` : p.rule.when.kind === 'booked' ? 'Only for new bookings' : p.at < now ? 'Skipped' : 'Scheduled';
        return <li key={p.key} className={s > 0 ? 'sent' : ''}>
          <button className="linkish" onClick={() => setOpen(o => (o === p.key ? null : p.key))}><b>{p.rule.name}</b> · {p.rule.when.kind === 'booked' ? 'right after booking' : at(p.at)}</button>
          <span className="hint">{state}</span>
          {open === p.key && <div className="bubble">{p.body}</div>}
        </li>;
      })}</ul>}
  </div>;
}
