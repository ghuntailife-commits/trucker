'use client';
import { useMemo } from 'react';
import type { Contact, LogEvent } from '../../src/rules/types';
import { weekOfCalls } from '../../src/contacts/signals';
import { TZ } from './shared';
import { VIEW_COLOR, type View } from './contactsNext';

type Props = {
  counts: Record<View,number>;
  meetingDays: {todayCount:number; tomorrowCount:number};
  log: LogEvent[];
  contacts: Contact[];
  now: number;
  pick: (v:View)=>void;
};

function weekday(key:number) {
  const at = Date.UTC(Math.floor(key/10000), Math.floor(key/100)%100-1, key%100);
  return ['Su','Mo','Tu','We','Th','Fr','Sa'][new Date(at).getUTCDay()];
}

export function ContactInsights({counts,meetingDays,log,contacts,now,pick}:Props) {
  const week = useMemo(()=>weekOfCalls(log,new Set(contacts.map(c=>c.id)),now,TZ),[log,contacts,now]);
  const max = Math.max(1,...week.flatMap(d=>[d.dials,d.reached]));
  const cards = [
    ['active','Active contacts','fresh','fresh'],
    ['appt','Appointments',null,null],
    ['follow','Follow-ups','callback','callbacks'],
    ['sold','Clients','past','past presentations']
  ] as const;
  return <div className="ctSummary" role="group" aria-label="Current deck and lists">
    {cards.map(([key,label,related,detail])=>
      <div className="ctMetric" key={key} style={{'--tone':VIEW_COLOR[key]} as React.CSSProperties}>
        <button type="button" onClick={()=>pick(key)}>
          <span>{label}</span><strong>{counts[key].toLocaleString()}</strong>
          {!related && <small>{meetingDays.todayCount} today · {meetingDays.tomorrowCount} tomorrow</small>}
        </button>
        {related && <button type="button" className="ctRelated" onClick={()=>pick(related)}>
          {counts[related].toLocaleString()} {detail} ›
        </button>}
      </div>)}
    <div className="ctTrend">
      <div><b>Last 7 days</b><small>{week.reduce((a,d)=>a+d.dials,0)} dials</small><small>{week.reduce((a,d)=>a+d.reached,0)} reached</small></div>
      {week.map((day,i)=><span key={day.key} tabIndex={0} role="img" aria-label={day.date+' · '+day.dials+' dials · '+day.reached+' reached'}>
        <i style={{height:day.dials/max*100+'%'}}/><i style={{height:day.reached/max*100+'%'}}/>
        <b aria-hidden="true">{i===6?'Today':weekday(day.key)}</b>
        <em>{day.date} · {day.dials} dials · {day.reached} reached</em>
      </span>)}
    </div>
  </div>;
}
