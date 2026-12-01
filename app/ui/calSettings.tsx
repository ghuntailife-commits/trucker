'use client';
// Calendar colors and settings (George, 2026-12-01: "customize their color schemes and everything just like they would
// on google calendar"): a color for each kind of event, ready-made schemes, soft or solid blocks, how tall the hours
// are, which day the week starts, appointment reminders, team colors and the booking link.
import { useEffect, useRef } from 'react';
import { PALETTE, KIND_LABEL, SCHEMES, DEFAULT_KIND, ALERT_CHOICES, alertLabel, hexOf, kindColor, type CalLook, type ColorKind, type ColorId } from '../../src/calendar/colors';
import { DEFAULT_BOOKING, bookingPath, newToken, type Booking } from '../../src/calendar/booking';

/** The eleven Google colors as dots; `def` adds a first dot for "back to the default". */
export function Swatches({ value, onPick, def }: { value?: string; onPick: (c: string | undefined) => void; def?: string }) {
  return <div className="swatches">
    {def && <button className={!value ? 'on' : ''} style={{ ['--sw' as string]: def }} title="Default color" aria-label="Default color" onClick={() => onPick(undefined)} />}
    {PALETTE.map(c => <button key={c.id} className={value === c.id ? 'on' : ''} style={{ ['--sw' as string]: c.hex }} title={c.name} aria-label={c.name} onClick={() => onPick(c.id)} />)}
  </div>;
}

const KINDS: ColorKind[] = ['appt', 'confirmed', 'callback', 'followup', 'sold', 'presented', 'noshow', 'mine', 'gcal'];

export function CalSettings({ look, setLook, booking, setBooking, agents, onClose, onCopied }: {
  look: CalLook; setLook: (f: (l: CalLook) => CalLook) => void; booking?: Booking; setBooking: (b: Booking | undefined) => void;
  agents: { id: string; name: string }[]; onClose: () => void; onCopied: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.calset')) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const set = (c: Partial<CalLook>) => setLook(l => ({ ...l, ...c }));
  const alerts = look.apptAlerts ?? [10];
  const url = booking?.token && typeof location !== 'undefined' ? location.origin + bookingPath(booking.token) : '';
  return <div className="pop" ref={box} role="dialog" aria-label="Calendar colors and settings">
    <h4>Color schemes</h4>
    <div className="schemes">{SCHEMES.map(s => <button key={s.id} className="btn sm" onClick={() => set({ kinds: { ...s.kinds } })}>
      <i>{(['appt', 'callback', 'sold', 'mine'] as ColorKind[]).map(k => <b key={k} style={{ ['--sw' as string]: hexOf(s.kinds[k]) }} />)}</i>{s.name}</button>)}</div>
    <h4>Color for each kind</h4>
    {KINDS.map(k => <div className="krow" key={k}><span>{KIND_LABEL[k]}</span>
      <Swatches value={kindColor(look, k)} onPick={c => set({ kinds: { ...(look.kinds ?? {}), [k]: (c ?? DEFAULT_KIND[k]) as ColorId } })} /></div>)}
    {agents.length > 0 && <><h4>Team calendar colors</h4>
      {agents.map(a => <div className="krow" key={a.id}><span>{a.name}</span>
        <Swatches value={look.agents?.[a.id]} def="#9aa3b2" onPick={c => { const ag = { ...(look.agents ?? {}) }; if (c) ag[a.id] = c as ColorId; else delete ag[a.id]; set({ agents: ag }); }} /></div>)}</>}
    <h4>Look</h4>
    <div className="krow"><span>Blocks</span><div className="seg mini">
      {(['soft', 'solid'] as const).map(v => <button key={v} className={(look.style ?? 'soft') === v ? 'on' : ''} onClick={() => set({ style: v })}>{v === 'soft' ? 'Soft' : 'Solid'}</button>)}</div></div>
    <div className="krow"><span>Hour height</span><div className="seg mini">
      {(['compact', 'comfy', 'roomy'] as const).map(v => <button key={v} className={(look.density ?? 'comfy') === v ? 'on' : ''} onClick={() => set({ density: v })}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div></div>
    <div className="krow"><span>Week starts on</span><div className="seg mini">
      {([[1, 'Monday'], [0, 'Sunday']] as const).map(([v, l]) => <button key={v} className={(look.weekStart ?? 1) === v ? 'on' : ''} onClick={() => set({ weekStart: v })}>{l}</button>)}</div></div>
    <h4>Appointment reminders</h4>
    <div className="schemes">{ALERT_CHOICES.map(m => <button key={m} className={`chip ${alerts.includes(m) ? 'on' : ''}`}
      onClick={() => set({ apptAlerts: alerts.includes(m) ? alerts.filter(x => x !== m) : [...alerts, m].sort((a, b) => a - b) })}>{alertLabel(m).replace(' before', '')}</button>)}</div>
    <p className="hint">A card pops up this long before each appointment. Callbacks still pop up at their time.</p>
    <h4>Booking link</h4>
    {booking?.on && url ? <>
      <div className="booklink"><code>{url}</code>
        <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(url).then(onCopied, () => {}); }}>Copy</button>
        <a className="btn sm" href={url} target="_blank" rel="noreferrer">Open</a></div>
      <div className="krow"><span>People can book up to</span><select value={booking.days} onChange={e => setBooking({ ...booking, days: +e.target.value })}>
        {[3, 7, 14, 21, 30].map(n => <option key={n} value={n}>{n} days ahead</option>)}</select></div>
      <div className="krow"><span>Notice needed</span><select value={booking.notice} onChange={e => setBooking({ ...booking, notice: +e.target.value })}>
        {[1, 2, 4, 12, 24].map(n => <option key={n} value={n}>{n} hour{n === 1 ? '' : 's'}</option>)}</select></div>
      <label className="nefull"><span className="hint">Heading on the page</span><input value={booking.title ?? ''} onChange={e => setBooking({ ...booking, title: e.target.value.slice(0, 80) })} /></label>
      <p className="hint">Contacts pick an open half hour inside your working hours. It lands on your calendar as a confirmed appointment, matched to the contact by phone number (or added under Booked online).</p>
      <div className="dacts"><button className="linkish" onClick={() => setBooking({ ...booking, token: newToken() })}>Make a new link (old one stops working)</button>
        <button className="linkish danger" onClick={() => setBooking({ ...booking, on: false })}>Turn off</button></div>
    </> : <>
      <p className="hint">A link you text or email to contacts so they can pick an open time on your calendar themselves.</p>
      <button className="btn sm primary" onClick={() => setBooking({ ...DEFAULT_BOOKING, ...(booking ?? {}), on: true, token: booking?.token || newToken() })}>Turn on my booking link</button>
    </>}
    <div className="dacts"><button className="linkish" onClick={() => setLook(() => ({}))}>Reset colors and look</button></div>
  </div>;
}
