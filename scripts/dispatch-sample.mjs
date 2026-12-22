import {build} from 'esbuild'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
if(process.env.VERCEL_ENV==='production')throw Error('Review only')
const source=`
import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import {AppointmentsPage} from './app/ui/appointments'
import {moveBooking} from './src/calendar/reschedule'
import {TAGS} from './src/rules/tags'
const day=Date.parse('2026-12-21T00:00:00-05:00'),now=day+10.65*3600000
const names='Isla Hayes,Theo Park,Rosa Bell,James Clark,Nina Reed,Owen Hill,Lia West,Jon Hale,Nora King,Max Ross,Ada Ray,Ian Ford,Jay Cole,Ana Cruz,Lily Stone,Sam Kim,Cal Rice,Leo Gray,April Moss,Alex Lake,Mia Banks,Dean Hall,Eva Wood,Amir Khan,Rae Snow,Luke Finch,Aria Lee,Zoe Wynn,Neil Fox'.split(',')
const slots=[[0,11,60,1],[0,12.5,30,2],[0,14,45,3],[0,16,60,0],[1,10,30,0],[1,11.5,60,1],[1,13,60,2],[1,15,60,3],[1,17.5,60,1],[2,10,60,1],[2,12,45,3],[2,14,60,0],[2,14.5,60,2],[2,16,30,1],[3,11,30,0],[3,13,60,1],[3,16,30,2],[4,10,60,0],[4,11.5,60,1],[4,15,60,3],[5,11,60,1],[5,13,30,2],[6,12,60,0],[7,12,60,1],[8,11,60,0],[9,15,45,3],[10,14,30,0]]
const contacts=names.map((name,i)=>{
 const [first,last]=name.split(' '),[d,h,mins,k]=slots[i]||[0,0,0,0],at=day+(24*d+h)*3600000
 const note=['Prefers a short overview of the will kit before the coverage review.','Call during the lunch break. Asked about adding a beneficiary.','Requested the later slot so both partners can attend.','Wants a walkthrough of the discount card.'][i%4]
 const stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}).format(at)
 return {first,last,id:String(i),state:'FL',company:['Harbor Freight Co-op','Metro Transit','Coastal Electric','Lakeside Logistics'][i%4],city:'Miami',phone:'30555501'+String(i).padStart(2,'0'),zone:'ET',list:'Member benefits',calls:2,tag:!mins?'':k===2?TAGS.callback:TAGS.scheduled,callAt:mins?at:null,confirmedAt:k===1?now:null,callLen:{at,mins},notes:'12/20: Call notes (AI): '+note+(k===3?' | 12/21: Appointment moved to '+stamp:'')}
})
function Demo(){
 const [rows,set]=useState(contacts),[undo,save]=useState(null),[msg,say]=useState('')
 const change=(id,patch,txt)=>{save(rows);set(rows.map(r=>r.id===id?{...r,...patch}:r));say(txt)}
 const sample=()=>say('Preview only · No calls, texts or account changes.')
 const d={contacts:rows,byId:new Map(rows.map(x=>[x.id,x])),now,log:[{kind:'Tag',tag:TAGS.calledInto,at:day-7*86400000+12*3600000,contactId:'0'}],sales:[{at:day+9*3600000,contactId:'28',alp:930,alpType:'Standard'}],noSales:[{at:day+9.75*3600000,contactId:'27',reason:'Review',objections:[],followUp:'2026-12-22',followUpNote:'Check in'}],say,confirm:id=>change(id,{confirmedAt:now},'Confirmed'),book:(id,k,at)=>change(id,{tag:k==='appt'?TAGS.scheduled:TAGS.callback,callAt:at,confirmedAt:null,callLen:null},'Booked'),
 rebook:(id,k,c,seen)=>{const r=moveBooking(rows.find(x=>x.id===id),k,c,now,'America/New_York',seen);if(r.refused)return say(r.refused);change(id,r.contact,r.message)},press:sample,outcome:sample,batch:sample,amend:sample,remindersOff:sample}
 return <><div className="reviewbar"><strong>Dispatch · Appointments</strong><span>Fictional data · Interactive preview</span><button className="btn" onClick={()=>location.reload()}>Reset</button><button className="btn" onClick={()=>{const root=document.documentElement;root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'}}>Switch theme</button></div>
 <AppointmentsPage agent="fictional" d={d} onDial={sample} onCall={sample} onResult={sample} onText={sample} onMail={sample}/>
 {msg&&<div role="status" className="demoToast">{msg}{undo&&<button className="btn" onClick={()=>{set(undo);save(null);say('')}}>Undo</button>}<button className="btn" onClick={()=>say('')}>Dismiss</button></div>}</>
}
createRoot(document.getElementById('root')).render(<Demo/>)
`
const out=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',minify:true,format:'iife',write:false,outdir:'review-out',define:{'process.env.NODE_ENV':'"production"','process.env':'{}','process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'""'},
plugins:[{name:'offline',setup(b){
 b.onLoad({filter:/myReminders\.tsx$/},()=>({contents:'export const ApptReminders=()=>null'}))
 b.onLoad({filter:/agentSeeds\.ts$/},()=>({contents:'export const agentSeed=()=>null,storageKey=()=>"sample";'}))
 b.onLoad({filter:/app-store[\\/]store\.ts$/},()=>({contents:'export const loadState=async()=>null,saveState=()=>{};'}))
}}]})
mkdirSync('review-out',{recursive:true})
const css=readFileSync('app/globals.css','utf8')+out.outputFiles.find(x=>x.path.endsWith('.css')).text+
'.reviewbar,.demoToast{display:flex;align-items:center;gap:10px;background:var(--panel);padding:10px 26px;border-bottom:1px solid var(--line);flex-wrap:wrap}.reviewbar strong{font:600 21px var(--serif)}.reviewbar span{margin-right:auto;color:var(--muted);font-size:12px}.demoToast{position:fixed;bottom:16px;left:4%;max-width:92%;border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 26px #08173333;z-index:600}@media(max-width:640px){.reviewbar{padding:8px 14px;gap:6px}.reviewbar strong{font-size:16px}.reviewbar .btn{font-size:11px;padding:5px}.reviewbar span{width:100%;order:3}}'
writeFileSync('review-out/style.css',css)
writeFileSync('review-out/app.js',out.outputFiles.find(x=>x.path.endsWith('.js')).text)
for(const theme of ['light','dark'])writeFileSync('review-out/'+(theme==='light'?'index':'night')+'.html','<!DOCTYPE html><html lang="en" data-theme="'+theme+'"><head><meta charset="utf-8"><title>Dispatch · Calendar review</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="connect-src '+ "'none'"+'"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>')
