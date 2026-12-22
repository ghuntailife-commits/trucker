'use client';
// Month view (George, 2026-12-01): six weeks on one screen, up to three things a day, "+N more" and the day number open Day view.
import type { CalItem } from '../../src/calendar/events';
import type { MyEvent } from '../../src/calendar/myEvents';
import { status, badge, Mark, type Context } from './calendarPolish';
import css from './calendarPolish.module.css';
import { useState } from 'react';
import { moveDay } from '../../src/calendar/moveDay';
import { addDays, parts } from '../../src/rules/time';
import { TZ, timeOnly } from './shared';
import { inkOn } from '../../src/calendar/colors';

type Entry = { mark?:ReturnType<typeof status>; key: string; at: number; label: string; color: string; allDay?: boolean };
const SHOWN = 3;

export function MonthGrid({ context, canMove, onMove, days, month, items, mine, outside, team = [], firstDay = 1, today, sel, onPick, onDay, onSlot, paint, nameOf }: {
  context:Map<string,Context>;
  canMove?: (it: CalItem) => boolean;
  onMove?: (it: CalItem, time: number | null) => void;
  paint: (key: string, kind: string, own?: string) => string; firstDay?: 0 | 1; team?: { key: string; at: number; name: string; color: string }[];
  /** Click empty space in a day: new event that day. */ onSlot?: (t: number) => void;
  days: number[]; month: number; items: CalItem[]; mine: MyEvent[]; outside: { id: string; title: string; start: number }[];
  today: number; sel: string | null; onPick: (key: string) => void; onDay: (t: number) => void;
  nameOf: (it: CalItem) => { name: string; company: string };
}) {
  const [drag, setDrag] = useState<CalItem | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const clear = () => { setOver(null); setDrag(null); };
  const handles = (key: string) => {
    const it = items.find(x => x.key === key);
    if (!it || !canMove?.(it) || !onMove) return {};
    return { draggable: true,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', 'Dispatch booking');
        setDrag(it);
      }, onDragEnd: clear };
  };
  const heads = firstDay === 1 ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return <section className={`panel mgrid ${css.month}`} aria-label="Month">
    <div className="mg-head">{heads.map(h => <div key={h}>{h}</div>)}</div>
    <div className="mg-body">
      {days.map(t => {
        const until = addDays(t, 1, TZ), p = parts(t, TZ);
        const list: Entry[] = ([
          ...items.filter(it => it.at >= t && it.at < until).map(it => ({ key: it.key, at: it.at, label: nameOf(it).name, mark:status(it,context.get(it.key)), allDay: it.allDay,
            color: paint(it.key, it.kind === 'appt' && it.label === 'Confirmed' ? 'confirmed' : it.kind) })),
          ...mine.filter(e => e.start >= t && e.start < until).map(e => ({ key: 'm' + e.id, at: e.start, label: e.title, allDay: e.allDay, color: paint('m' + e.id, 'mine', e.color) })),
          ...outside.filter(e => e.start >= t && e.start < until).map(e => ({ key: 'g' + e.id, at: e.start, label: e.title, color: paint('g' + e.id, 'gcal') })),
          ...team.filter(e => e.at >= t && e.at < until).map(e => ({ key: e.key, at: e.at, label: e.name, color: e.color })),
        ] as Entry[]).sort((a, b) => Number(!a.allDay) - Number(!b.allDay) || a.at - b.at);
        return <div key={t} onDragOver={e => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = t < today ? 'none' : 'move'; setOver(t); }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
          onDrop={e => {
            if (!drag) return;
            e.preventDefault(); clear();
            if (t >= today) onMove?.(drag, moveDay(drag.at, t, TZ));
          }}
          className={`mg-day ${over === t ? t < today ? 'drop-past' : 'drop-preview' : ''} ${p.m !== month ? 'out' : ''} ${t === today ? 'today' : ''}`} onClick={e => { if (e.target === e.currentTarget && onSlot) onSlot(t); }}>
          <button className="mg-num" onClick={() => onDay(t)} title="Open this day">{p.d}</button>
          {list.slice(0, SHOWN).map(e => e.allDay
            ? <button key={e.key} className={`mg-ev mg-all ${sel === e.key ? 'on' : ''}`} style={{ ['--ev' as string]: e.color, ['--evink' as string]: inkOn(e.color) }} onClick={() => onPick(e.key)} title={`${e.label} · all day`}>{e.mark&&<Mark kind={e.mark}/>}{e.label}</button>
            : <button key={e.key} {...handles(e.key)} className={`mg-ev ${sel === e.key ? 'on' : ''}`} onClick={() => onPick(e.key)} title={`${timeOnly(e.at)} ${e.label} ${badge(e.mark)?.[1]??""}`}>
            {e.mark?<Mark kind={e.mark}/>:<i style={{ background: e.color }} />}<span className="mg-t">{timeOnly(e.at).replace(':00', '').replace(' ', '').toLowerCase()}</span> {e.label}</button>)}
          {list.length > SHOWN && <button className="mg-more linkish" onClick={() => onDay(t)}>+{list.length - SHOWN} more</button>}
        </div>;
      })}
    </div>
  </section>;
}
