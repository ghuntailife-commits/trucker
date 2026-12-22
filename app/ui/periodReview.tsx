'use client';
import { useMemo, useState } from 'react';
import { prodMonth, productionWindow } from '../../src/rules/prodMonth';
import { paceSeries, calendarIndex } from './experienceMetrics';
import { addDays } from '../../src/rules/time';
import { pAt, type SaleRecord } from '../../src/rules/results';
import { Panel, fmt$, fmtK } from './charts';
import styles from './periodReview.module.css';

type Period = ReturnType<typeof productionWindow>;
type Scope = 'Total'|'Standard'|'Trial';
type Props = {period:Period; sales:SaleRecord[]; tz:string; goal:number;
  open:(title:string, match:(s:SaleRecord)=>boolean)=>void};

export function PeriodReview({period:p,sales,tz,goal,open}:Props) {
  const [scope,setScope]=useState<Scope>('Total');
  const [cursor,setCursor]=useState<number|null>(null);
  const count=p.current?p.day:p.days;
  const prev=prodMonth(p.prevStart,tz);
  const previousDays=calendarIndex(p.start,tz)-calendarIndex(p.prevStart,tz);
  const actual=useMemo(()=>paceSeries(sales,p.start,count,tz,scope),[sales,p.start,count,tz,scope]);
  const before=useMemo(()=>paceSeries(sales,p.prevStart,previousDays,tz,scope),[sales,p.prevStart,previousDays,tz,scope]);
  const day=Math.min(count,cursor??count);
  const matched=Math.min(previousDays,day);
  const delta=actual[matched-1]-before[matched-1];
  const peak=Math.max(...actual,...before,1);
  const exact=(value:number)=>value.toLocaleString('en-US',{style:'currency',currency:'USD'});
  const length=Math.max(p.days,previousDays);
  const x=(n:number)=>n/length*1000;
  const y=(n:number)=>150-140*n/peak;
  const line=(values:number[])=>[0,...values].map((v,i)=>x(i)+','+y(v)).join(' ');
  const date=(start:number,n:number)=>new Intl.DateTimeFormat('en-US',{timeZone:tz,month:'short',day:'numeric'}).format(addDays(start,n-1,tz));
  const show=(start:number,n:number,title:string)=>{
    const end=addDays(start,n,tz);
    open(title+' · '+scope+' ALP through '+date(start,n),s=>pAt(s)>=start && pAt(s)<end && (scope==='Total'||s.alpType===scope));
  };
  const completed=count-1;
  return <Panel span={2} title="ALP pace" meta={'Production day '+count+' of '+p.days}
    foot={p.current ? (completed ? 'Projected finish '+fmt$(actual[completed-1]/completed*p.days)+' · based on '+completed+' completed calendar days'
      : 'Projection starts after the first full day.') : 'Closed production month · sales use their assigned production dates.'}>
    <div className={styles.layout}>
      <div className={styles.head}>
        <div role="group" aria-label="ALP type" className="seg mini">
          {(['Total','Standard','Trial'] as const).map(k=><button key={k} aria-pressed={scope===k} className={scope===k?'on':''} onClick={()=>setScope(k)}>{k}</button>)}
        </div>
        {scope==='Total' && p.current && goal>0 && <span>{actual[count-1]>=goal?'Goal reached':fmt$(goal-actual[count-1])+' to goal'} · {fmt$(goal)} target</span>}
      </div>
      <div className={styles.values} aria-live="off">
        <button onClick={()=>show(p.start,day,p.title)}><span>{p.label} · {date(p.start,day)}</span><strong>{fmt$(actual[day-1])} ›</strong></button>
        <button onClick={()=>show(p.prevStart,matched,prev.label)}><span>{prev.label} · {date(p.prevStart,matched)}</span><strong>{fmt$(before[matched-1])} ›</strong></button>
        <div><span>Through day {matched} of both</span><strong>{delta>0?'+':delta<0?'−':''}{fmt$(Math.abs(delta))}</strong></div>
      </div>
      <details className="dispatch-disclosure">
        <summary>Daily ALP and cumulative totals</summary>
        <div className="tscroll"><table className="qt"><thead><tr><th>Day</th><th>{p.label}</th><th>Daily ALP</th><th>Running ALP</th><th>{prev.label} running ALP</th></tr></thead>
          <tbody>{actual.map((value,i)=><tr key={i}>
            <td>{i+1}</td><td>{date(p.start,i+1)}</td>
            <td><button className="linkish" onClick={()=>{
              const from=addDays(p.start,i,tz),to=addDays(from,1,tz);
              open(scope+' ALP · '+date(p.start,i+1),s=>pAt(s)>=from && pAt(s)<to && (scope==='Total'||s.alpType===scope));
            }}>{exact(value-(actual[i-1]??0))}</button></td>
            <td>{exact(value)}</td><td>{i<previousDays?exact(before[i]):'—'}</td>
          </tr>)}</tbody>
        </table></div>
      </details>
      <div className={styles.plot} onPointerMove={e=>{
        if(e.pointerType!=='mouse') return;
        const rect=e.currentTarget.getBoundingClientRect();
        setCursor(Math.min(count,Math.max(1,Math.round((e.clientX-rect.left)/rect.width*length))));
      }} onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect();setCursor(Math.min(count,Math.max(1,Math.round((e.clientX-r.left)/r.width*length))));}}>
        <svg aria-hidden="true" viewBox="0 0 1000 160" preserveAspectRatio="none">
          {[10,80,150].map(h=><line key={h} x2="1000" y1={h} y2={h} stroke="var(--line)"/>)}
          <polygon points={line(actual)+' '+x(count)+',150'} fill="var(--link)" opacity=".08"/>
          <polyline points={line(before)} stroke="var(--muted)" strokeDasharray="5 5"/>
          <polyline points={line(actual)} stroke="var(--link)"/>
          <line x1={x(day)} x2={x(day)} y2="150" stroke="var(--link)" strokeDasharray="3 3"/>
        </svg>
        <span className={styles.dot} style={{left:x(day)/10+'%',top:y(actual[day-1])/1.6+'%'}}/>
        <small>{fmtK(peak)}</small>
      </div>
      <div className={styles.axis}><span>Day 1</span><span>Solid · {p.label}　 Dashed · {prev.label}</span><span>Day {length}</span></div>
      <div className={styles.slider}>Inspect day {day}
        <input type="range" aria-label="Inspect production day" min={1} max={count} value={day} aria-valuetext={'Day '+day+' · '+date(p.start,day)+' · '+exact(actual[day-1])} disabled={count===1}
          onChange={e=>setCursor(Number(e.target.value))}/>
        <button className="linkish" onClick={()=>setCursor(null)}>Latest</button>
      </div>
      {day>matched && <small>{prev.label} ended after {matched} days. The difference compares only those days.</small>}
    </div>
  </Panel>;
}
