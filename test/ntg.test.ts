import { describe, expect, it } from 'vitest';
import { emptyDoc, type Report, type ArchivedWeek } from '../src/productionPilot/doc';
import { netToGross, ntgTrend, percent } from '../src/productionPilot/ntg';
import { withArchive, reviewedPolicies } from '../src/productionPilot/icmPreview';
import { decodeReview } from '../src/productionPilot/receiveReview';

describe('Personal NTG uses signed, same-report dollars',()=>{
  it('keeps zeros, reversals and values above 100%, excludes invalid denominators',()=>{
    expect(percent(netToGross({gross:783000,net:591000}))).toBe('75.5%');
    expect(netToGross({gross:100,net:0})).toBe(0);
    expect(netToGross({gross:200,net:-100})).toBe(-.5);
    expect(netToGross({gross:100,net:125})).toBe(1.25);
    for(const gross of [0,null,-200])expect(netToGross({gross,net:50})).toBeNull();
  });
  it('takes the newest snapshot once per month and keeps corrections and missing sides distinct',()=>{
    const d=emptyDoc();
    const add=(seq:number,month:string,asOf:string,gross:number|null,net:number|null,voided:Report['voided']=null)=>{
      const id='snap'+seq;
      d.reports[id]={seq,id,month,asOf,gross,net,at:1,note:'',voided};
    };
    add(1,'2026-12','2026-12-18',100,50);
    add(2,'2026-12','2026-12-25',200,150);
    add(3,'2026-12','2026-12-25',200,100);
    add(4,'2027-01','2026-12-31',150,90);
    add(5,'2027-01','2027-01-08',null,100);
    add(6,'2027-01','2027-01-09',200,200,{at:1,why:'duplicate'});
    expect(ntgTrend(d).map(x=>x.ratio)).toEqual([null,.5]);
    expect(ntgTrend(d,'2027-01').map(x=>x.ratio)).toEqual([null,.6]);
    expect(ntgTrend(d,'2026-12').map(x=>x.id)).toEqual(['snap3','snap1']);
  });
});

describe('archive and preview stay distinct',()=>{
  const payee='TEST01';
  const sample=(period:string):ArchivedWeek=>({kind:'weeklyPreview',source:'advance',period,
    rows:[{person:'Sample Lee',writer:'DEMO',own:true,policy:'PX11',events:[{type:'Issue',line:'Life',trailer:'',alp:40000,impact:40000,run:'2026-01-02',section:'Submit'}]}]});
  it('allows only a single verified owner across the batch',()=>{
    const report={...sample('2026, Week 01, Jan 02'),payee};
    const payload={kind:'archiveWeekly',reports:[report],payee};
    const decode=(x:unknown)=>decodeReview(JSON.stringify(x),19);
    expect(decode(payload)).toMatchObject({body:{action:'icmArchiveWeekly',expected:19},preview:null});
    expect(decode({...payload,payee:'OTHER'})).toBeNull();
    expect(decode({...payload,reports:Array(111).fill(report)})).toBeNull();
    expect(decode({...payload,kind:'bridgeBatch'})).toBeNull();
    const pair={gross:12000,net:11500};
    const month={life:pair,health:{gross:0,net:0},total:pair};
    const personal={scope:'Personal',payee,selectedPayee:payee,week:3,selectedWeek:3,asOf:'2026-01-16',
      months:[{...month,month:'2026-01'},{...month,month:'2025-12'}]};
    expect(decode({kind:'archiveMTD',reports:[personal]})).toMatchObject({body:{action:'icmArchive',expected:19},preview:null});
    expect(decode({kind:'archiveMTD',reports:[{...personal,selectedPayee:'OTHER'}]})).toBeNull();
  });
  it('retains over six weeks, overlays a preview once, and restores the saved evidence on disconnect',()=>{
    const d=emptyDoc();
    const weeks=Array.from({length:9},(_,i)=>sample('2026, Week 0'+(i+1)+', Jan 02'));
    d.weekly=Object.fromEntries(weeks.map((w,i)=>['advance|2026|0'+(i+1),w]));
    const combined=withArchive(d,{history:[{...weeks[1],payee,rows:[]}]});
    expect(combined.history).toHaveLength(9);
    expect(reviewedPolicies(combined).trails[0].visits).toHaveLength(8);
    expect(reviewedPolicies(withArchive(d,{})).trails[0].visits).toHaveLength(9);
    expect(d.credits).toEqual({});
    expect(Object.values(d.weekly).some(w=>'payee' in w)).toBe(false);
  });
});
