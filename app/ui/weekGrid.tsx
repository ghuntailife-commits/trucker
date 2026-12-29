'use client';
// The Appointments week as a real calendar (George, 2026-11-26): hours down the side, every appointment a
// 30-minute block, open time left empty, appointments, callbacks and your own events dragged to a new half hour,
// and a click on open time to create an event there.
import { status, badge, Mark, Meter, type Context } from './calendarPolish';
import type { DayLoad } from '../../src/calendar/capacity';
import css from './calendarPolish.module.css';
import styles from './calendarReview.module.css';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import type { CalItem } from '../../src/calendar/events';
import type { MyEvent } from '../../src/calendar/myEvents';
import { hourRange, lanes, snapSlot, isOpen, SLOT_MIN, BLOCK_MS, type WorkHours } from '../../src/calendar/grid';
import { parts } from '../../src/rules/time';
import { timeOnly, TZ } from './shared';
import { inkOn } from '../../src/calendar/colors';

const dayHead = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const dayNum = new Intl.DateTimeFormat('en-US', { timeZone: TZ, day: 'numeric' });
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
const short = (t: number) => timeOnly(t).replace(/\s?[AP]M$/, '');

type Drag = { key: string; x0: number; y0: number; grab: number; moved: boolean; day: number; slot: number; resize?: boolean; len?: number };
/** Click and drag on open time to make an event that long (George, 2026-12-01). */
type Draw = { day: number; from: number; to: number };
/** One block on the grid: a contact's appointment/callback/result, one of the agent's own events, a Google event or a teammate's. */
type Block = { key: string; at: number; len: number; name: string; company: string; label: string; kind: string; tone: string; movable: boolean; color: string };
/** A teammate's appointment or callback on the team calendar: read only. */
export type TeamBlock = { key: string; at: number; mins?: number; name: string; company: string; label: string; color: string };

export function WeekGrid({ context, loads, onDay, days, items, mine, today, now, sel, onPick, canMove, onMove, onResize, onMoveMine, onResizeMine, onSlot, onMenu, nameOf, tone, hours, outside = [], team = [], paint, slotPx = 26, solid = false }: {
  context:Map<string,Context>; loads:DayLoad[]; onDay:(day:number)=>void;
  /** The color of a block (src/calendar/colors.ts). */ paint: (key: string, kind: string, own?: string) => string;
  slotPx?: number; solid?: boolean; team?: TeamBlock[];
  hours?: WorkHours; outside?: { id: string; title: string; start: number; end: number }[]; days: number[]; items: CalItem[]; mine: MyEvent[]; today: number; now: number; sel: string | null;
  onPick: (key: string) => void; canMove: (it: CalItem) => boolean; onMove: (it: CalItem, at: number) => void;
  /** Stretch a booked appointment or callback (calendar engine, 2026-12-21). */ onResize?: (it: CalItem, mins: number) => void;
  onMoveMine: (id: string, at: number) => void; onResizeMine: (id: string, mins: number) => void; onSlot: (at: number, mins?: number) => void; onMenu: (key: string, x: number, y: number) => void;
  nameOf: (it: CalItem) => { name: string; company: string }; tone: (it: CalItem) => string;
}) {
  // each column is one day (weekends can be hidden, so the next column may be days later)
  const dayOf = (at: number) => days.findIndex(t => at >= t && at < t + 86_400_000);
  const SLOT_PX = slotPx;
  const marks=new Map(items.map(it=>[it.key,status(it,context.get(it.key))]));
  const allDay = items.filter(it => it.allDay);
  const allDayMine = mine.filter(e => e.allDay);
  const blocks: Block[] = [
    ...items.filter(it => !it.allDay).map(it => { const n = nameOf(it); return { key: it.key, at: it.at, len: (it.mins ?? SLOT_MIN) * 60_000, name: n.name, company: n.company, label: it.label, kind: it.kind, tone: tone(it), movable: canMove(it), color: paint(it.key, it.kind === 'appt' && it.label === 'Confirmed' ? 'confirmed' : it.kind) }; }),
    ...mine.filter(e => !e.allDay).map(e => ({ key: 'm' + e.id, at: e.start, len: e.mins * 60_000, name: e.title, company: e.note ?? '', label: 'My event', kind: 'mine', tone: 'grey', movable: true, color: paint('m' + e.id, 'mine', e.color) })),
    // the agent's own Google Calendar events: busy time, read only (George, 2026-11-27)
    ...outside.map(e => ({ key: 'g' + e.id, at: e.start, len: Math.max(BLOCK_MS, e.end - e.start), name: e.title, company: 'Google Calendar', label: 'Google', kind: 'gcal', tone: 'grey', movable: false, color: paint('g' + e.id, 'gcal') })),
    ...team.map(t => ({ key: t.key, at: t.at, len: Math.max(BLOCK_MS, (t.mins ?? 30) * 60_000), name: t.name, company: t.company, label: t.label, kind: 'team', tone: 'grey', movable: false, color: t.color })),
  ].filter(b => dayOf(b.at) >= 0);
  const minsOf = (at: number) => Math.round((at - days[dayOf(at)]) / 60_000);
  const [first, last] = hourRange(blocks.flatMap(b => [minsOf(b.at), minsOf(b.at) + b.len / 60_000 - SLOT_MIN]));
  const slots = (last - first) * (60 / SLOT_MIN);
  const cols = useRef<(HTMLDivElement | null)[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<{key:string; left:number; top:number} | null>(null);
  const preview = peek && blocks.find(b => b.key === peek.key);
  const info=peek && context.get(peek.key);
  const state=peek && badge(marks.get(peek.key));
  function showPreview(node: HTMLElement, key: string) {
    const box = node.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left, window.innerWidth - 306));
    const top = box.bottom + 204 <= window.innerHeight ? box.bottom + 6 : Math.max(8, box.top - 204);
    setPeek({key, left, top});
  }
  useEffect(() => {
    if (!peek) return;
    const clear = () => setPeek(null);
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') clear(); };
    window.addEventListener('scroll',clear,true);
    window.addEventListener('resize',clear);
    window.addEventListener('keydown',escape);
    return () => {
      window.removeEventListener('scroll',clear,true);
      window.removeEventListener('resize',clear);
      window.removeEventListener('keydown',escape);
    };
  },[peek]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ day: number; slot: number } | null>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  const drawRef = useRef<Draw | null>(null);
  drawRef.current = draw;
  // click and drag down open time: the new event covers the half hours dragged over
  useEffect(() => {
    if (!draw) return;
    document.body.classList.add('dragging');
    const move = (e: PointerEvent) => {
      const d = drawRef.current; if (!d) return;
      const r = cols.current[d.day]?.getBoundingClientRect(); if (!r) return;
      const slot = Math.min(slots - 1, Math.max(0, Math.floor((e.clientY - r.top) / SLOT_PX)));
      if (slot !== d.to) setDraw({ ...d, to: slot });
    };
    const up = () => {
      const d = drawRef.current; setDraw(null); if (!d) return;
      const a = Math.min(d.from, d.to), b = Math.max(d.from, d.to);
      onSlot(slotAt(d.day, a), b > a ? (b - a + 1) * SLOT_MIN : undefined);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => { document.body.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!draw]);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const slotAt = (day: number, slot: number) => days[day] + (first * 60 + slot * SLOT_MIN) * 60_000;
  const where = (x: number, y: number, grab: number) => {
    let day = -1;
    cols.current.forEach((el, i) => { const r = el?.getBoundingClientRect(); if (r && x >= r.left && x < r.right) day = i; });
    if (day < 0) return null;
    const r = cols.current[day]!.getBoundingClientRect();
    return { day, slot: snapSlot(((y - r.top - grab) / SLOT_PX) * SLOT_MIN, first, last) };
  };

  // scroll to about an hour before now (or 8 AM) the first time
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const nowMin = Math.round((now - today) / 60_000);
    const target = nowMin > first * 60 && nowMin < last * 60 ? nowMin - 60 : 8 * 60;
    el.scrollTop = Math.max(0, ((target - first * 60) / SLOT_MIN) * SLOT_PX);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!drag) return;
    document.body.classList.add('dragging');
    window.getSelection()?.removeAllRanges();
    const move = (e: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      e.preventDefault();
      const moved = d.moved || Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 5;
      if (d.resize) {   // stretch: bottom edge follows the pointer, own events in half hours, bookings in 15 minutes (Codex review)
        const b = blocks.find(x => x.key === d.key); if (!b) return;
        const unit = b.kind === 'mine' ? SLOT_MIN : 15;
        const steps = Math.max(1, Math.round((b.len / 60_000 + ((e.clientY - d.y0) / SLOT_PX) * SLOT_MIN) / unit));
        setDrag({ ...d, moved, len: steps * unit * 60_000 }); return;
      }
      const w = moved ? where(e.clientX, e.clientY, d.grab) : null;
      setDrag({ ...d, moved, ...(w ?? {}) });
    };
    const up = (event: PointerEvent) => {
      const d = dragRef.current; setDrag(null);
      if (!d) return;
      const b = blocks.find(x => x.key === d.key);
      if (!d.moved || !b) { onPick(d.key); return; }
      if (d.resize) {
        if (!d.len || d.len === b.len) return;
        if (b.kind === 'mine') onResizeMine(b.key.slice(1), d.len / 60_000);
        else { const it = items.find(x => x.key === b.key); if (it) onResize?.(it, d.len / 60_000); }
        return;
      }
      const target = where(event.clientX, event.clientY, d.grab);
      const rect = scroller.current?.getBoundingClientRect();
      if (!target || !rect || event.clientY < rect.top || event.clientY >= rect.bottom || event.clientX < rect.left || event.clientX >= rect.right) return;
      const at = slotAt(target.day, target.slot);
      if (at === b.at) { onPick(d.key); return; }
      if (b.kind === 'mine') onMoveMine(b.key.slice(1), at);
      else { const it = items.find(x => x.key === b.key); if (it) onMove(it, at); }
    };
    const cancel = () => { dragRef.current = null; setDrag(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      document.body.classList.remove('dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag]);

  const startDrag = (e: React.PointerEvent, b: Block) => {
    if (e.button !== 0 || !b.movable) return;
    e.preventDefault(); e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrag({ key: b.key, x0: e.clientX, y0: e.clientY, grab: Math.min(e.clientY - r.top, SLOT_PX - 4), moved: false, day: dayOf(b.at), slot: Math.round((minsOf(b.at) - first * 60) / SLOT_MIN) });
  };

  const nowMin = (now - today) / 60_000;
  const dragging = drag?.moved && !drag.resize ? blocks.find(x => x.key === drag.key) : undefined;
  const ghostAt = dragging && drag ? slotAt(drag.day, drag.slot) : 0;
  // Include the tail of long events. Adjacent appointments are not conflicts.
  const conflicts = new Set(dragging ? blocks.filter(b => b.key !== dragging.key &&
    b.at < ghostAt + dragging.len && b.at + b.len > ghostAt).map(b => b.key) : []);
  const priorTimes = useRef(new Map<string, number>());
  useEffect(() => {
    const times = new Map(blocks.map(b => [b.key, b.at] as const));
    const old = priorTimes.current;
    priorTimes.current = times;
    if (!old.size || typeof matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    scroller.current?.querySelectorAll<HTMLElement>('[data-block-key]').forEach(el => {
      const key = el.dataset.blockKey!;
      if (old.has(key) && old.get(key) !== times.get(key))
        el.animate?.([{ transform: 'scale(.97)', opacity: .68 }, { transform: 'none', opacity: 1 }], { duration: 210, easing: 'ease-out' });
    });
  }, [items, mine, outside, team]);

  return (
    <section className={`panel wgrid ${css.grid} ${solid ? 'solid' : ''}`} style={{ ['--wgn' as string]: days.length }}>
      {peek && preview && !drag && !draw && createPortal(
        <div className={`${styles.peek} ${css.peek}`} aria-hidden="true" style={{left:peek.left,top:peek.top}}>
          <span>{timeOnly(preview.at)} – {timeOnly(preview.at + preview.len)}</span>
          <strong>{preview.name}</strong>
          {preview.company && <small>{preview.company.slice(0,48)} · </small>}
          <small>{state ? state[1] : preview.label}</small>
          {info?.place && <small> · {info.place}</small>}
          {info?.own && <p><b>Note</b> {info.own}</p>}
          {info?.note && <p><b>Last call</b> {info.note}</p>}
          {preview.movable && <footer>Drag to move · Pull lower edge to resize</footer>}
        </div>, document.body)}
      <div className="wg-head">
        <div className="wg-gut" />
        {days.map((t,i) => <div key={t} className={`wg-dh ${css.header} ${t === today ? 'today' : ''}`}><span>{dayHead.format(t)}</span><b>{dayNum.format(t)}</b>{t === today && <em>Today</em>}
          {loads[i] && <button className={css.day} onClick={()=>onDay(t)} title={'Open day · '+loads[i].busy+' min occupied · '+loads[i].free+' min open'} aria-label={dayHead.format(t)+' '+dayNum.format(t)+', '+loads[i].count+' scheduled, '+loads[i].free+' minutes open. Open day'}>
            <Meter load={loads[i]}/>
            <small>{t<today?'Past':loads[i].count?loads[i].count+' booked':loads[i].off?'Day off':!loads[i].total?'Ended':'Open'}</small>
          </button>}</div>)}
      </div>
      {(allDay.length > 0 || allDayMine.length > 0) && <div className="wg-all">
        <div className="wg-gut"><span>Any time</span></div>
        {days.map((t, i) => <div key={t} className="wg-allday">
          {allDay.filter(it => dayOf(it.at) === i).map(it => { const n = nameOf(it); return (
            <button key={it.key} className={`wg-chip ${it.kind} ${sel === it.key ? 'on' : ''}`} onClick={() => onPick(it.key)} onContextMenu={e => { e.preventDefault(); onPick(it.key); onMenu(it.key, e.clientX, e.clientY); }} title={`${n.name} · ${it.label}`}>
              {it.kind==="followup"&&<Mark kind="follow"/>}{n.name} <i className={`spill ${tone(it)}`}>{it.label}</i></button>); })}
          {allDayMine.filter(e => dayOf(e.start) === i || (e.start < t && e.start + e.mins * 60_000 > t)).map(e =>
            <button key={e.id} className={`wg-chip mine ${sel === 'm' + e.id ? 'on' : ''}`} style={{ ['--ev' as string]: paint('m' + e.id, 'mine', e.color) }}
              onClick={() => onPick('m' + e.id)} onContextMenu={x => { x.preventDefault(); onPick('m' + e.id); onMenu('m' + e.id, x.clientX, x.clientY); }} title={`${e.title} · all day`}>{e.title}</button>)}
        </div>)}
      </div>}
      <div className="wg-body" ref={scroller}>
        <div className="wg-gut wg-hours" style={{ height: slots * SLOT_PX }}>
          {Array.from({ length: last - first }, (_, h) => <span key={h} style={{ top: h * 2 * SLOT_PX }}>{hourLabel(first + h)}</span>)}
        </div>
        {days.map((t, i) => {
          const here = blocks.filter(b => dayOf(b.at) === i);
          // side by side by the height drawn (a 10-minute callback still draws one half-hour row), overlaps by real length
          const lay = lanes(here.map(b => ({ key: b.key, start: b.at, len: Math.max(b.len, BLOCK_MS) })));
          const others = here.filter(b => b.key !== drag?.key);
          
          const busy = others.map(b => ({ start: b.at, len: b.len }));
          const free = (at: number) => isOpen([], at, busy);
          const past = t < today;
          const hoverAt = hover?.day === i ? slotAt(i, hover.slot) : 0;
          return (
            <div key={t} ref={el => { cols.current[i] = el; }} className={`wg-col ${t === today ? 'today' : ''} ${past ? 'past' : ''}`} style={{ height: slots * SLOT_PX }}
              onPointerDown={e => {
                if (e.button !== 0 || drag || e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('wg-slot') && !(e.target as HTMLElement).classList.contains('wg-off')) return;
                const r = e.currentTarget.getBoundingClientRect(); const slot = Math.floor((e.clientY - r.top) / SLOT_PX);
                if (slot < 0 || slot >= slots) return;
                if (slotAt(i, slot) < now - BLOCK_MS) return;   // a click on the past still says why, on click
                e.preventDefault(); setHover(null); setDraw({ day: i, from: slot, to: slot });
              }}
              onMouseMove={e => { if (drag || draw) return; const r = e.currentTarget.getBoundingClientRect(); const slot = Math.floor((e.clientY - r.top) / SLOT_PX); setHover(slot >= 0 && slot < slots ? { day: i, slot } : null); }}
              onMouseLeave={() => setHover(null)}
              onClick={e => { if (drag || draw) return; const r = e.currentTarget.getBoundingClientRect(); const slot = Math.floor((e.clientY - r.top) / SLOT_PX); if (slot >= 0 && slot < slots && slotAt(i, slot) < now - BLOCK_MS && !(e.target as HTMLElement).closest('.wg-ev')) onSlot(slotAt(i, slot)); }}>
              {Array.from({ length: slots }, (_, s) => <div key={s} className={`wg-slot ${s % 2 ? 'half' : ''}`} style={{ top: s * SLOT_PX, height: SLOT_PX }} />)}
              {hours && (() => {   // time outside the agent's working hours is greyed out (still usable)
                const px = (m: number) => Math.max(0, Math.min(slots, (m - first * 60) / SLOT_MIN)) * SLOT_PX;
                if (!hours.days.includes(parts(t, TZ).wd)) return <div className="wg-off" style={{ top: 0, height: slots * SLOT_PX }}><span>Day off</span></div>;
                return <>{px(hours.start) > 0 && <div className="wg-off" style={{ top: 0, height: px(hours.start) }} />}
                  {px(hours.end) < slots * SLOT_PX && <div className="wg-off" style={{ top: px(hours.end), height: slots * SLOT_PX - px(hours.end) }} />}</>;
              })()}
              {draw?.day === i && (() => { const a = Math.min(draw.from, draw.to), b = Math.max(draw.from, draw.to); return <div className="wg-draw" style={{ top: a * SLOT_PX + 1, height: (b - a + 1) * SLOT_PX - 2 }}>
                {timeOnly(slotAt(i, a))} – {timeOnly(slotAt(i, b + 1))}</div>; })()}
              {hoverAt > 0 && !drag && !draw && hoverAt >= now && free(hoverAt) &&
                <div className="wg-open" style={{ top: hover!.slot * SLOT_PX, height: SLOT_PX }}>+ {timeOnly(hoverAt)} open</div>}
              {t === today && nowMin >= first * 60 && nowMin <= last * 60 && <div className={`wg-now ${styles.today} ${css.now}`} style={{ top: ((nowMin - first * 60) / SLOT_MIN) * SLOT_PX }} />}
              {here.map(b => {
                const l = lay.get(b.key) ?? { lane: 0, of: 1 };
                const top = ((minsOf(b.at) - first * 60) / SLOT_MIN) * SLOT_PX;
                const mark=marks.get(b.key), symbol=badge(mark);
                const stretching = drag?.resize && drag.key === b.key && drag.len;
                const h = Math.max(1, (stretching ? drag.len! : b.len) / BLOCK_MS) * SLOT_PX;
                return (
                  <button key={b.key} type="button" data-block-key={b.key}
                    data-state={mark} className={`wg-ev ${css.card} ${conflicts.has(b.key) ? 'conflict' : ''} ${b.kind} ${sel === b.key ? 'on' : ''} ${b.movable ? 'movable' : ''} ${b.len > BLOCK_MS ? 'tall' : ''} ${drag?.key === b.key && drag.moved ? 'lifted' : ''}`}
                    style={{ top: top + 1, height: h - 2, left: `calc(${(100 / l.of) * l.lane}% + 2px)`, width: `calc(${100 / l.of}% - 4px)`, ['--ev' as string]: b.color, ['--evink' as string]: inkOn(b.color) }}
                    aria-label={`${b.name} · ${symbol?.[1]??b.label} · ${timeOnly(b.at)} to ${timeOnly(b.at+b.len)} · ${b.company}`}
                    onPointerEnter={e=>{ if(e.pointerType==='mouse' && !e.buttons) showPreview(e.currentTarget,b.key); }}
                    onPointerLeave={()=>setPeek(null)}
                    onFocus={e=>{if(e.currentTarget.matches(':focus-visible')) showPreview(e.currentTarget,b.key);}}
                    onBlur={()=>setPeek(null)}
                    onPointerDown={e => { setPeek(null); startDrag(e, b); }}
                    onContextMenu={e => { e.preventDefault(); onPick(b.key); onMenu(b.key, e.clientX, e.clientY); }}
                    onClick={() => { if (!b.movable) onPick(b.key); }}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPeek(null); onPick(b.key); } }}>
                    {mark && <Mark kind={mark}/>}
                    <b>{short(b.at)}</b> <span>{b.name}</span>
                    {h>=48 && !stretching && <small><span className={css.detail}>{symbol?.[1]??b.label} · {Math.round(b.len/60000)}m</span><span className={css.range}>{short(b.at)}–{short(b.at+b.len)}</span><span className={css.start}>{short(b.at)}</span></small>}
                    {(b.kind === 'mine' || (b.movable && !!onResize && (b.kind === 'appt' || b.kind === 'callback'))) && <i className="wg-grip" title="Drag to make it longer or shorter"
                      onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
                        setDrag({ key: b.key, x0: e.clientX, y0: e.clientY, grab: 0, moved: false, day: dayOf(b.at), slot: 0, resize: true, len: b.len }); }} />}
                    {stretching && <em className="wg-len">{timeOnly(b.at)}–{timeOnly(b.at + drag.len!)}</em>}
                  </button>
                );
              })}
              {dragging && drag?.day === i && (() => {
                const bad = ghostAt < now, ok = conflicts.size === 0;
                return <div className={`wg-ghost ${css.ghost} ${dragging.len <= BLOCK_MS && SLOT_PX < 32 ? 'compact-preview' : ''} ${bad ? 'bad' : ok ? '' : 'busy'}`} style={{ top: drag.slot * SLOT_PX + 1, height: Math.max(1, dragging.len / BLOCK_MS) * SLOT_PX - 2 }}>
                  <b>{bad ? 'Past · ' : ok ? '✓ ' : 'Overlap · '}{timeOnly(ghostAt)}</b>
                  <span>to {timeOnly(ghostAt + dragging.len)} · {dragging.name}</span></div>;
              })()}
            </div>
          );
        })}
      </div>
    </section>
  );
}
