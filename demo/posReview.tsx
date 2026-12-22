// Standalone review. All edits remain in memory. Calls and outcomes are simulated.
import {createRoot} from 'react-dom/client';
import {useState,useRef} from 'react';
import {PosPage} from '../app/ui/pos';
import {startNumber,markNumber,callable,peopleOf,syncPhones} from '../src/pos/policy';
import {TAGS} from '../src/rules/tags';
const now=Date.now(),yesterday=now-86400000;
function policy(no,first,last,age,plan,amount,monthly,stage='Active',assocOf='',payer=first,beneficiary=''){
 const name=last+', '+first;
 return {policyNumber:no,name,first,last,age:String(age),dob:'04/15/'+(2026-age),gender:'',owner:name,payer:last+', '+payer,owners:name,beneficiary,home:'',mobile:'',fix:[],street:'24 Sample Lane',city:'Miami',state:'FL',zip:'33127',address:'24 Sample Lane · Miami, FL 33127',email:'',spouseName:'',spouseDob:'',spouseGender:'',language:'English',importedAt:now,assocOf,fields:{Stage:stage,StatusCode:stage,MonthlyBilling:monthly.toFixed(2),AnnualBilling:(monthly*12).toFixed(2),IssueDate:stage==='Lapsed'?'02/07/17':'09/08/21',Paidto:'01/08/27',PolicyNumber:no,BillingMode:'Monthly',DueDay:'08'},plans:[{plan,coverage:amount,annPrem:monthly*12,cease:'—',age:String(age-5)}],comments:'Illustrative policy only',requirements:'',alerts:[]}
}
const home=[
 policy('EX20104','Daniel','Hayes',43,'Whole Life',75000,85.5,'Active','','Daniel','Morgan Hayes'),
 policy('EX20108','Morgan','Hayes',40,'20 Year Term',150000,39.25,'Active','EX20104','Daniel','Daniel Hayes'),
 policy('EX20115','Daniel','Hayes',43,'Term',50000,19,'Lapsed','EX20104','Daniel','Morgan Hayes')]
home.push(policy('EX20118','Casey','Hayes',38,'Whole Life',65000,94,'Lapsed','EX20104','Casey','Daniel Hayes'))
home[3].fields.StatusCode='Declined'
home.push(policy('EX20123','Daniel','Hayes',43,'20 Year Term',100000,32.25,'Active','EX20104','Daniel','Morgan Hayes'))
home[4].fields.IssueDate='11/02/25'
home[4].fields.Paidto='01/02/27'
home[4].fields.DueDay='02'
home[0].plans.push({plan:'ADB',coverage:25000,annPrem:36,cease:'65',age:'38'})
const data=[home,[policy('EX30517','Nina','Brooks',51,'Whole Life',100000,124.5,'Active','','Nina','Grace Brooks')],[policy('EX41621','Jordan','Mills',35,'Term',120000,33,'Pending')],[policy('EX57841','Riley','Knight',56,'Whole Life',35000,67)]]
const initial=data.map((policies,i)=>{
 const p=policies[0],id=String(i+1)
 if(i===3)p.fix=[{which:'mobile',text:'DO NOT CALL'}]
 else p.mobile='305555010'+i
 if(!i)policies[1].mobile='3055550112'
 const c={id,seq:i,first:p.first,last:p.last,list:'POS',phone:p.mobile,backup:'',email:'',zone:'ET',city:p.city,state:p.state,zip:p.zip,tag:'',callAt:null,dials:i+1,addedAt:now,lastDialed:yesterday,notes:['12/21: Morgan asked to review both policies on the same call. Best after 6 PM.','12/18: Confirm the preferred mailing address.','12/20: Requested an update on the application.','12/17: Verify contact information before the next call.'][i],pos:{policies}}
 const people=peopleOf(c)
 if(!i)people[0].numbers[0].last={at:yesterday,result:'vm'}
 return syncPhones({...c,pos:{policies,people}})
})
function Preview(){
 const [rows,set]=useState(initial),[call,setCall]=useState(null),[message,say]=useState(''),timer=useRef(null)
 function notify(msg){say(msg);clearTimeout(timer.current);timer.current=setTimeout(()=>say(''),3200)}
 function batch(label,{changed=[],added=[]},msg){set(old=>[...old.map(c=>changed.find(x=>x.id===c.id)??c),...added]);if(msg)notify(msg)}
 const update=c=>batch('',{changed:[c]},'')
 const d={contacts:rows,byId:new Map(rows.map(c=>[c.id,c])),log:[],sales:[],now,batch,say:notify,note:(id,t)=>{set(old=>old.map(c=>c.id===id?{...c,notes:c.notes+' | 12/22: '+t}:c));notify('Note saved for this preview')}}
 const api={call,inCall:!!call,onCallNumber:(c,n)=>{if(call)return;update(startNumber(c,n));setCall({id:c.id,at:Date.now()});notify('Simulated call · No number dialed')},onEnd:()=>setCall(null),onAction:(_,a)=>notify(a+' · External action disabled in preview'),onResult:(c,k,o)=>{
 const id=c.pos.current??callable(c)[0]?.n.id
 const result=k==='noanswer'?'noanswer':k==='voicemail'?'vm':k==='bad'?'wrong':'reached'
 const x=id?markNumber(c,id,result,Date.now()):c
 update({...x,dials:c.dials+1,lastDialed:Date.now(),tag:({callback:TAGS.callback,appt:TAGS.scheduled,notint:TAGS.saidNo,hungup:'HUNG UP',dnc:TAGS.dnc})[k]||'',notes:c.notes+' | 12/22: '+[k,o.when,o.note].filter(Boolean).join(' · ')})
 setCall(null);notify('Sample result saved · No real appointment or message')
 }}
 return <><style>{'.sample{display:flex;align-items:center;gap:12px;padding:10px 24px;background:var(--panel);border-bottom:1px solid var(--line);flex-wrap:wrap}.sample b{font:600 21px var(--serif)}.sample span{font-size:13px;color:var(--muted);margin-right:auto}.sim{position:fixed;bottom:18px;left:20px;background:var(--text);color:var(--panel);z-index:30;border-radius:10px;padding:12px 18px;max-width:90%;pointer-events:none}@media(max-width:650px){.sample{padding:8px 10px;gap:6px}.sample span{order:3;width:100%}.sample b{font-size:17px;margin-right:auto}.sample button{font-size:12px;padding:6px}}'}</style>
 <header className="sample"><b>Dispatch · POS</b><span>Fictional households · Simulated calls and AI briefs</span><button className="btn" onClick={()=>{localStorage.removeItem('dispatch-pos-view');location.reload()}}>Reset</button><button className="btn" onClick={()=>{const e=document.documentElement;e.dataset.theme=e.dataset.theme==='dark'?'light':'dark'}}>Switch theme</button></header>
 <PosPage d={d} api={api} canImport={false} onDialDeck={()=>notify('Power dialing is disabled in the preview')}/>
 {message&&<div className="sim" role="status">{message}</div>}</>
}
createRoot(document.getElementById('root')).render(<Preview/>)
