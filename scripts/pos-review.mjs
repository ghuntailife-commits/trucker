// Preview only. Excludes the live brief provider, network calls and database credentials.
import {build} from 'esbuild'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
if(process.env.VERCEL_ENV==='production') throw Error('Sample only')
const r=await build({entryPoints:['demo/posReview.tsx'],bundle:true,minifyWhitespace:true,minifySyntax:true,format:'iife',jsx:'automatic',target:'es2020',write:false,outdir:'review-out',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},
plugins:[{name:'fictional',setup(b){b.onLoad({filter:/usePosBrief\.ts$/},()=>({loader:'ts',contents:`
import {useState} from 'react'
export function usePosBrief(c){
 const [busy,set]=useState(false),[version,change]=useState(false);
 const b={snapshot:[c.pos.policies.length+' policies on the household record. Check the insured cards for the active coverage by person.'],opportunities:['Ask which family expenses are most important to protect before discussing any changes.'],watch:[c.id==='1'?'The older term plan lapsed. Verify its status separately from active coverage.':'Check for updated contact and beneficiary details.'],plan:version?['Start with the most recent note.','Ask the owner to confirm payment arrangements.','Agree on a follow-up date.']:['Confirm you are speaking with the policy owner.','Review each insured separately.','Confirm the preferred next step.'],codes:[{code:'ADB',meaning:'Accidental death benefit. Check the policy for terms.'}],sources:[{n:1,title:'Fictional training example'}]};
 return {b,busy,err:'',make:()=>{set(true);setTimeout(()=>{change(v=>!v);set(false)},450)}}
}`}))}}]})
mkdirSync('review-out',{recursive:true})
writeFileSync('review-out/preview.js',r.outputFiles.find(f=>f.path.endsWith('.js')).text)
writeFileSync('review-out/preview.css',readFileSync('app/globals.css','utf8')+'\n'+r.outputFiles.find(f=>f.path.endsWith('.css')).text)
for(const mode of ['light','dark'])writeFileSync('review-out/'+(mode==='dark'?'night':'index')+'.html',`<!doctype html><html lang="en" data-theme="${mode}"><head><meta charset="UTF-8"><title>Dispatch · POS review</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; script-src 'self'"><link rel="stylesheet" href="/preview.css"></head><body><div id="root"></div><script src="/preview.js"></script></body></html>`)
