'use client';
import {useMemo} from 'react';
import type {Contact, LogEvent} from '../../src/rules/types';
import {weekOfCalls} from '../../src/contacts/signals';
import {TZ} from './shared';
import {VIEW_COLOR,type View} from './contactsNext';

export function ContactInsights({counts,log,contacts,now,pick}:{counts:Record<View,number>;log:LogEvent[];contacts:Contact[];now:number;pick:(v:View)=>void}){
 const week=useMemo(()=>weekOfCalls(log,new Set(contacts.map(c=>c.id)),now,TZ),[log,contacts,now]);
 const max=Math.max(1,...week.flatMap(d=>[d.dials,d.reached]));
 return <div className="ctSummary" aria-label="Current deck and lists">
   {([['active','Active contacts'],['appt','Booked'],['follow','To follow up'],['sold','Clients']] as const).map(([key,label])=>
   <button type="button" key={key} style={{'--tone':VIEW_COLOR[key]} as React.CSSProperties} onClick={()=>pick(key)}>
    <span>{label}</span><strong>{counts[key].toLocaleString()}</strong>
    <small>{key==='active'?counts.fresh+' fresh':key==='appt'?counts.missed+' no-shows':key==='follow'?counts.callback+' callbacks':counts.past+' presented'}</small>
   </button>)}
   <div className="ctTrend">
    <div><b>Last 7 days</b><small>{week.reduce((a,d)=>a+d.dials,0)} dials</small><small>{week.reduce((a,d)=>a+d.reached,0)} reached</small></div>
    {week.map(day=><span key={day.key} tabIndex={0} aria-label={day.date+' · '+day.dials+' dials · '+day.reached+' reached'}>
      <i style={{height:day.dials/max*100+'%'}}/><i style={{height:day.reached/max*100+'%'}}/>
      <em>{day.date} · {day.dials} dials · {day.reached} reached</em>
    </span>)}
   </div>
 </div>;
}
