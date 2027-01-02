'use client';

import { useState } from 'react';
import type { Doc } from '../../src/productionPilot/doc';
import { dayTextY, monthText, usd } from '../../src/productionPilot/basics';
import { ntgTrend, percent } from '../../src/productionPilot/ntg';
import s from './productionDesk.module.css';

export function NtgTrend({doc, month, choose}: {doc:Doc; month:string|null; choose:(m:string)=>void}) {
  const [detail, setDetail] = useState(false), [expand, setExpand] = useState(false);
  const byDate = detail && !!month;
  const points = ntgTrend(doc, byDate ? month : undefined);
  const scale = Math.max(1,...points.map(r => Math.abs(r.ratio ?? 0)));
  return <section className={'panel '+s.ledger} aria-label="Net to gross trend">
    <div className={s.head}>
      <div><h2>NTG over time</h2><div className={s.muted}>Personal ICM net ALP ÷ gross ALP on the same report</div></div>
      <div role="group" aria-label="NTG period" className={s.periods}>
        <button className="btn sm" aria-pressed={!byDate} onClick={()=>{setDetail(false);setExpand(false)}}>By month</button>
        {month && <button className="btn sm" aria-pressed={byDate} onClick={()=>{setDetail(true);setExpand(false)}}>Within {monthText(month)}</button>}
      </div>
    </div>
    {!points.length ? <p className={s.note}>Save Personal MTD reports from the archive or enter an ICM report to see the trend.</p> : <>
      <div className={s.trendHeaders}><span>{byDate?'As of':'ICM month'}</span><span>Gross</span><span>Net</span><span>NTG</span><span/></div>
      {points.slice(0,expand?undefined:6).map(r=>{
        const row=<>
          <span>{byDate?dayTextY(r.asOf):monthText(r.month)}{!byDate && <small>As of {dayTextY(r.asOf)}</small>}</span>
          <span>{r.gross===null?'—':usd(r.gross)}</span><span>{r.net===null?'—':usd(r.net)}</span>
          <b className={(r.ratio??0)<0?s.red:''}>{percent(r.ratio)}</b>
          <span aria-hidden className={s.trendBar}>{r.ratio!==null && <i style={{width:Math.abs(r.ratio)*100/scale+'%',background:r.ratio<0?'var(--red)':'var(--teal)'}}/>}</span>
        </>;
        return byDate ? <div className={s.trend} key={r.id}>{row}</div> :
          <button className={s.trend} key={r.id} onClick={()=>{choose(r.month);setDetail(true);setExpand(false)}}>{row}</button>;
      })}
      {points.length>6 && <div className={s.more}><button className="linkish" onClick={()=>setExpand(!expand)}>{expand?'Show fewer':'Show all '+points.length}</button></div>}
      <div className={s.note}>{byDate?'Each date shows the running MTD total.':'Latest report per month. Select a month to see earlier snapshots.'} A dash means an amount is missing or gross is zero or negative. The WGB quality measure can use a different period.</div>
    </>}
  </section>;
}
