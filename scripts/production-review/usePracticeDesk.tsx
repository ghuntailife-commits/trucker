// Offline practice data. There is no Dispatch, ICM or Impact connection in this module.
// The page calls the actual pilot session, command validators, save and undo logic.
import { usePilot, type PilotDesk } from '../../app/ui/pilotState';
import { PILOT_AGENT } from '../../src/productionPilot/access';
import type { Send } from '../../src/productionPilot/client';
import { dayPlus, mark, usd } from '../../src/productionPilot/basics';
import { emptyDoc, labelOf, type Doc, type Item, type Track } from '../../src/productionPilot/doc';
import { newWork, ownerOf } from '../../src/productionPilot/mod';
import { buildPilot } from '../../src/productionPilot/view';
import { saleFacts } from '../../src/productionPilot/sales';
import { changesBetween } from '../../src/productionPilot/commands';
import { readDoc, type Line } from '../../src/productionPilot/shape';
import { Ask, handle, loadAll, type Entry, type Store } from '../../src/productionPilot/service';
import { importArchive } from '../../src/productionPilot/importMTD';
import { importArchiveWeekly } from '../../src/productionPilot/weekArchive';
import { saveRelease } from '../../src/productionPilot/saveRelease';
import type { WeeklyPreview, IcmSnapshots, WgbPreview } from '../../src/productionPilot/icmPreview';
import type { BridgeReview, PolicyCheck, ReleaseMonth } from '../../src/productionPilot/bridge';
import { decodeReview } from '../../src/productionPilot/receiveReview';

const tz='America/New_York', payee='90000000', writer='DEMO1';
const jan='2027-01', dec='2026-12';
// Day 32 is Jan 1. All dates, including the two sides of the new year, are fixed.
const date=(n:number)=>dayPlus('2026-12-01', n-1);
const at=(n:number)=>Date.parse(date(n)+'T16:00:00Z');
const now=at(32)+3*3600_000;
const periods=['2026, Week 52, Dec 24','2027, Week 01, Dec 31'];
type Sample={name:string; tail:string; amount:number; sold:number; cleared?:number; approved?:number; uploaded?:number;
  posted?:number; credit?:number; hold?:number; released?:number; spouse?:string; trial?:boolean; unmatched?:boolean};
const book:Record<string,Sample>={
  sky:  { name:'Sky Harper',  tail:'1972', amount:980,  sold: 9, cleared:10, approved:11, uploaded:11, posted:14 },
  dev:  { name:'Dev Alden',   tail:'3015', amount:720,  sold:11, cleared:14, approved:15, uploaded:15, posted:17 },
  eli:  { name:'Eli Rowan',   tail:'7231', amount:1260, sold:21, cleared:22, approved:23, uploaded:23, posted:24 },
  mina: { name:'Mina Park',   tail:'0319', amount:1110, sold:21, cleared:22, approved:22, uploaded:23, posted:24 },
  jules:{ name:'Jules Reed',  tail:'7405', amount:840,  sold:21, cleared:22, approved:23, uploaded:24, hold:24, released:28, posted:29 },
  sim:  { name:'Simone Reed', tail:'7416', amount:630,  sold:21, cleared:22, approved:24, uploaded:24, posted:28, spouse:'jules' },
  ari:  { name:'Ari Flores',  tail:'6324', amount:1200, sold:22, cleared:23, approved:24, uploaded:28, posted:29 },
  max:  { name:'Max Lang',    tail:'1527', amount:990,  sold:22, cleared:24, approved:28, uploaded:28, posted:29, credit:690, trial:true },
  lila: { name:'Lila Crane',  tail:'4205', amount:1425, sold:23, cleared:28, approved:28, uploaded:29, posted:30 },
  iris: { name:'Iris Vale',   tail:'8462', amount:960,  sold:23, cleared:28, approved:29, uploaded:30, hold:30 },
  nico: { name:'Nico Price',  tail:'5182', amount:675,  sold:24, cleared:28, approved:28, uploaded:29, posted:30, unmatched:true },
  theo: { name:'Theo Brooks', tail:'9273', amount:1500, sold:28, cleared:30, approved:31 },
  noor: { name:'Noor Ellis',  tail:'3401', amount:1110, sold:28, trial:true },
  ava:  { name:'Ava Singh',   tail:'0722', amount:915,  sold:29 },
  rob:  { name:'Rob Hale',    tail:'2542', amount:995,  sold:30, cleared:31 },
  cora: { name:'Cora Bell',   tail:'4103', amount:1080, sold:31 },
};
const rows=Object.entries(book);
const saleRows=rows.map(([k,r])=>{
  const [first,last]=r.name.split(' ');
  return {contactId:'sample-'+(r.spouse||k),at:at(r.sold),spouse:!!r.spouse,who:{first,last},
    alp:r.amount,alpType:r.trial?'Trial':'Standard',source:['jules','sim','noor','cora'].includes(k)?'referral':'company'};
});
const numberOf=(key:string)=>'EX'+book[key].tail;
const policyId=(key:string)=>'policy-'+key;
const personal=(key:string)=>({policy:numberOf(key),writer,own:true as const,person:book[key].name.split(' ').reverse().join(', ').toUpperCase()});
const postedAmount=(s:Sample)=>(s.credit??s.amount)*100;
const annual=(s:Sample)=>s.amount*100;
const isJanuary=(s:Sample)=>s.sold>=21;
const data=emptyDoc();
const people=buildPilot({...saleFacts(saleRows),now,tz,doc:data}).people;
const personId=(key:string)=>[...people].find(([,i])=>i.name===book[key].name)![0];
const seen=(day:number,note='')=>({day:date(day),at:at(day),note});
function signed(key:string,run:number,month:string,gross:number,net:number,note:string){
  const seq=Object.keys(data.credits).length+1,id='entry-'+seq;
  data.credits[id]={id,month,run:date(run),ref:'ADV-'+String(seq).padStart(3,'0'),gross,net,
    policyId:book[key].unmatched?null:policyId(key),maybe:[],note,seq,at:at(run),voided:null,was:[]};
}
for (const [key,s] of rows) {
  const id=personId(key), pid=policyId(key);
  data.labels[id]=labelOf(people.get(id)!);
  if (!s.unmatched) data.policies[pid]={id:pid,number:numberOf(key),writer,app:'APP'+s.tail,insuredId:id,at:at(s.sold)};
  const t:Track={stages:{sent:seen(s.sold),submitted:seen(s.sold)},tags:{}};
  if (s.cleared) t.stages.cleared=seen(s.cleared);
  if (s.approved) t.stages.sga=seen(s.approved);
  if (s.uploaded) {
    t.stages.uploaded=seen(s.uploaded);
    t.tags.showing=seen(s.uploaded,s.hold?'Weekly Submit hold queue':'Weekly Submit');
  }
  if (s.posted) {
    if (!s.unmatched && !s.credit) t.tags.netted=seen(s.posted);
    const month=isJanuary(s)?jan:dec;
    signed(key,s.posted,month,postedAmount(s),postedAmount(s),
      s.unmatched?'Confirm the policy on the report.':s.credit?'One line credited. Review the remaining coverage.':'Personal advance detail');
  }
  if (key==='ari') t.tags.nsf=seen(31,'IPNSF on the Dec 31 advance report');
  data.tracks[id]=t;
}
// Reduction in January's net for an earlier month is separate from that earlier gross.
signed('dev',30,jan,0,-annual(book.dev),'Cancellation in Lost Business');
signed('ari',31,jan,0,-annual(book.ari),'Returned initial premium · IPNSF');
const totals=(month:string,end:number)=>Object.values(data.credits)
  .filter(r=>r.month===month && r.run<=date(end))
  .reduce((t,r)=>({gross:t.gross+r.gross,net:t.net+r.net}),{gross:0,net:0});
function report(month:string,day:number){
  const seq=Object.keys(data.reports).length+1,id='mtd-'+seq;
  data.reports[id]={id,month,asOf:date(day),...totals(month,day),note:'ICM · Personal MTD',seq,at:at(day),voided:null};
}
report(dec,14); report(dec,20); report(jan,24); report(jan,29); report(jan,31);

function track(key:string,kind:Item['kind'],ref:string,text:string,opened:number,due:number,
  response?:[number,string,number|null],closed?:[number,string]){
  const id='work-'+key, insuredId=personId(key), policy=numberOf(key);
  const item:Item={id,kind,ref,text,who:'',insuredId,policyId:policyId(key),opened:date(opened),due:date(due),
    state:closed?'done':response?'waiting':'open',at:at(opened),past:[],listed:null,
    reply:response?{at:at(response[0]),day:date(response[0]),what:response[1],check:response[2]?date(response[2]):null}:null,
    answer:closed?{at:at(closed[0]),day:date(closed[0]),proof:closed[1]}:null};
  if(kind==='mod'){
    const insured=book[key].name, owner=ownerOf(data,item,insured);
    const need=key==='sky'?'amendment':'note';
    item.mod=newWork({need,letter:{policy,insured,ref,need,amount:null,due:item.due,same:null,at:item.at}});
    if(item.reply) item.mod.sent.push({id:'sent-'+key,step:'note',round:1,day:item.reply.day,state:'sure',ref:'',
      text:item.reply.what,amount:null,skipped:[],at:item.reply.at,owner,moved:[],apart:null,found:null,stands:null,replaced:null});
  }
  data.items[id]=item;
}
track('eli','mod','M-104','Confirm the requested draft date in Impact',28,31);
track('cora','note','N-218','Clarify employment dates for underwriting',31,32);
track('noor','form','N-211','Send the signed questionnaire and reply in AWS',29,33);
track('sky','mod','M-092','Return the signed policy amendment',29,34);
track('mina','mod','M-102','Verify the updated payment frequency',28,36,[30,'Confirmed the payment frequency in the Impact note.',32]);
track('ava','note','N-213','Confirm the beneficiary relationship',30,37,[31,'Answered in the original AWS thread.',35]);
track('theo','note','N-205','Confirm employer name',28,30,[29,'Updated the employer in AWS.',null],[30,'Underwriting cleared the note in AWS.']);
track('lila','note','N-192','Verify the application date',24,28,[24,'Confirmed in AWS.',null],[28,'Underwriting accepted the update.']);

type SubmitPreview=Extract<WeeklyPreview,{source:'submit'}>;
type AdvancePreview=Extract<WeeklyPreview,{source:'advance'}>;
function statements(index:number):WeeklyPreview[]{
  const period=periods[index],inWeek=(day:number)=>index===0?day>=21&&day<=24:day>24&&day<=31;
  const submit:SubmitPreview={kind:'weeklyPreview',source:'submit',payee,period,rows:[]};
  const advance:AdvancePreview={kind:'weeklyPreview',source:'advance',payee,period,rows:[]};
  for(const [key,s] of rows){
    const base={line:'LIFE',alp:annual(s),trailer:''};
    const add=s.uploaded && inWeek(s.uploaded), fromHold=s.released && inWeek(s.released);
    if(add || fromHold)submit.rows.push({...personal(key),events:[{...base,type:'eApp',submitted:date(s.sold),
      section:fromHold?'Released from Hold Queue':s.hold?'Business in Hold Queue':'Immediate Release',
      run:fromHold?date(s.released!):s.hold?'':date(s.uploaded!)}]});
    const events:AdvancePreview['rows'][number]['events']=[];
    if(s.posted && inWeek(s.posted)) events.push({...base,type:'SUB',section:'Submit',run:date(s.posted),impact:postedAmount(s),
      trailer:key==='sim'?'NOADV':''});
    if(key==='ari' && inWeek(31)) events.push({...base,type:'RES',section:'Returned Initial Premium',trailer:'IPNSF',run:date(31),impact:-annual(s)});
    if(key==='dev' && inWeek(30)) events.push({...base,type:'CAN',section:'Lost Business',run:date(30),impact:-annual(s)});
    if(events.length) advance.rows.push({...personal(key),events});
  }
  return [submit,advance];
}
const {net}=totals(jan,31);
const bonus:WgbPreview={kind:'wgbPreview',payee,period:periods[1],month:'January',net,eligible:450000,benchmark:300000,
  weekly:150000,qualityType:'NTG',qualityBps:8820,adjustmentBps:500,paid:7500};
const november:ReleaseMonth={month:'2026-11',prior:'2026-10',status:'matched',payment:'matched',
  payDate:'2026-11-13',cycle:'2026-11-13',net:4000,ach:true,cleared:true,cash:4000,prepaid:100000,firstPrepaid:-21000,
  initial:-12000,ending:-4000,transfer:0,renewal:0,aal:5000,accounts:2,
  ledger:{opening:0,backend:12000,backendDebit:0,appointment:0,vote:0,fees:3000,act:0,att:0,other:0}};
const december:ReleaseMonth={month:'2026-12',prior:'2026-11',status:'matched',payment:'matched',
  payDate:'2026-12-15',cycle:'2026-12-16',net:77500,ach:true,cleared:true,cash:77500,prepaid:140000,firstPrepaid:-43000,
  initial:-14000,ending:-77500,transfer:0,renewal:0,aal:8000,accounts:2,
  ledger:{opening:-4000,backend:90000,backendDebit:0,appointment:3500,vote:1000,fees:0,act:4000,att:0,other:0}};
function impact(key:string,source:PolicyCheck['source'],status:string,icmStatus:string,followUp:string):PolicyCheck{
  const exact=!!book[key].uploaded;
  return {source,tail:book[key].tail,match:exact?'exact':'unmatched',status,icmStatus,followUp,
    reason:exact?'The policy, writer and insured match.':'No corresponding ICM entry in the two reviewed weeks.'};
}
const bridge:BridgeReview={kind:'bridgePreview',payee,months:[december,november],
  reports:[
    {title:'Weekly Advance',period:periods[1],lines:[['Total cash advance','$1,128.40'],['Chargebacks withheld','-$154.00'],['Total pending for next week','-$324.09']]},
    {title:'Weekly Bonus',period:periods[1],lines:[['MTD net production',usd(net)],['Bonus eligible',usd(bonus.eligible)],['Benchmark',usd(bonus.benchmark)],['Bonus payment',usd(bonus.paid)]]},
    {title:'Weekly Advance',period:periods[0],lines:[['Total cash advance','$712.80'],['Chargebacks withheld','$0.00']]},
  ],
  sources:[{source:'Applications',count:4,skipped:0,partial:false},{source:'MODs',count:1,skipped:0,partial:false}],
  cases:[
    impact('jules','Applications','SGA approved','Released and credited','Verify the release date in Weekly Submit.'),
    impact('iris','Applications','SGA approved','Business in Hold Queue','Look for a release in the next Weekly Submit.'),
    impact('cora','Applications','Sales notes','','Check the open AWS thread and its due date.'),
    impact('theo','Applications','SGA approved','','Check Weekly Submit after the next run.'),
    impact('ari','MODs','IPNSF','Returned initial premium','Confirm the requirement and due date on the original MOD.'),
  ]};
const received=decodeReview(JSON.stringify({kind:'bridgeBatch',review:bridge,comparisons:[...statements(0),...statements(1),bonus]}),0)?.preview;
if(received?.kind!=='bridgeBatch') throw new Error('Practice reports failed validation');
export const practiceReview:BridgeReview=received.review;
export const practiceSnapshots:IcmSnapshots=received.snapshots;

// Keep a real change history, including a previously saved month. Undoing any
// later practice action restores exactly the affected fields. Reload discards it all.
function memory():Store {
  let doc=emptyDoc();
  const log:Array<Line & Pick<Entry,'op'|'undone'> & {print:string}>=[];
  const push=(next:Doc,says:string,kind:string,when:number,op:string,print:string,undoes:number|null=null)=>{
    const changes=changesBetween(doc,next),revision=log.length+1;
    if(undoes) log[undoes-1].undone=true;
    log.push({revision,kind,says,at:when,undoes,undone:false,print,op,changes});
    doc=next;
    return revision;
  };
  const checked=readDoc(data);
  if(!checked)throw new Error('Invalid practice records');
  push(checked,'Loaded sample sales, policy links and follow-ups','sample',now-3_600_000,'practice-fixture-01',mark(checked));
  push({...checked,releases:{[november.month]:november}},'Saved November statement','saveRelease',now-600_000,'practice-fixture-02',mark(november));
  return {
    async sales(){ return saleRows; },
    async load(){ return {doc,revision:log.length}; },
    async history(limit){ return log.slice(-limit).reverse().map(({changes,print,...entry})=>entry); },
    async find(op){ const r=log.find(l=>l.op===op); return r?{revision:r.revision,print:r.print}:null; },
    async save(x){
      const r=log.find(l=>l.op===x.op);
      if(r)return r.print===x.print?{state:'repeat',revision:r.revision}:{state:'reused'};
      if(x.expected!==log.length)return {state:'stale',revision:log.length};
      return {state:'saved',revision:push(x.doc,x.says,x.kind,now,x.op,x.print,x.undoes)};
    },
    async changes(revision){ const r=log[revision-1]; return r?{changes:r.changes,undone:r.undone,says:r.says}:null; },
    async backup(){ return {doc,revision:log.length,history:log.map(({op,print,undone,...line})=>line)}; },
  };
}
const store=memory();
export const practiceSend:Send=async(method,agent,body,signal)=>{
  signal?.throwIfAborted();
  if(agent!==PILOT_AGENT) return {status:403,body:{}};
  if(method==='GET')return {status:200,body:{...await loadAll(store,agent,now)}};
  const req=body as {action?:string;payee?:string}|undefined;
  if(req?.action==='icmArchive')return importArchive(body,store,now,payee);
  if(req?.action==='icmArchiveWeekly')return importArchiveWeekly(body,store,now,payee);
  if(req?.action==='saveRelease')return saveRelease(body,store,now,payee);
  if(req?.action==='icmReady')return {status:200,body:{state:'ready'}};
  if(req?.action==='icmIdentity')return req.payee===payee?{status:200,body:{state:'matched'}}:{status:403,body:{state:'identity'}};
  const ask=Ask.safeParse(body);
  return ask.success?handle(ask.data,store,agent,now,tz):{status:422,body:{error:'Check the practice entry.'}};
};
export function usePracticeDesk():PilotDesk{
  return usePilot({agent:PILOT_AGENT,selfId:PILOT_AGENT,isAdmin:true,build:true,tz,clock:now,goTo:()=>{},send:practiceSend});
}
