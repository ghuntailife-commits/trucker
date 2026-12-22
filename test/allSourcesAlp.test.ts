import {it,expect} from 'vitest';
import {weekKey,monthStandard,weekStandard,rankAlpMonth,rankAlp} from '../src/team/board';
import {withNoProd,saleAlp,type SaleRecord} from '../src/rules/results';
import {daily,salesSummary} from '../src/reports/results';
const now=Date.parse('2026-12-22T12:00:00-05:00'),tz='America/New_York';
const sale=(list:string,alp:number):SaleRecord=>({
 at:now,contactId:list,alpType:'Standard',alp,monthly:alp/12,wholeLife:0,adb:0,
 email:'',note:'',calledInto:false,who:{first:'Test',last:'Record',phone:'',company:'',list}
});
const sales=[sale('Texas',240),sale('Hardcards',380),sale('POS',500)];
it('credits every source once on daily Results, goals, weekly and monthly boards',()=>{
 const report=salesSummary(sales,[],now,tz,2000);
 expect(sales.reduce((n,s)=>n+saleAlp(s),0)).toBe(1120);
 expect(report).toMatchObject({alp:1120,count:3,toGo:880,today:{alp:1120}});
 expect(daily([],sales,report.month,tz).reduce((n,d)=>n+d.alp,0)).toBe(1120);
 const week=weekStandard(sales,now,tz),month=monthStandard(sales,now,tz);
 const row={wk:weekKey(now,tz),...week,...month,day:20261222,agent:'sample',name:'Sample',at:now,dials:0,connects:0,booked:0};
 expect(rankAlp([row],row.wk)[0].std).toBe(1120);
 expect(rankAlpMonth([row],month.mo)[0].mstd).toBe(1120);
});
it.each(['POS','Hardcards','Texas'])('keeps Trial, no-production and production dates independent of %s',list=>{
 const entries:SaleRecord[]=[sale(list,100),{...sale(list,75),alpType:'Trial'},
   withNoProd(sale(list,5),true,now),{...sale(list,45),prodAt:Date.parse('2026-10-10')}];
 expect(weekStandard(entries,now,tz).std).toBe(100);
 expect(monthStandard(entries,now,tz).mstd).toBe(175);
 expect(salesSummary(entries,[],now,tz,200)).toMatchObject({alp:175,toGo:25});
});
