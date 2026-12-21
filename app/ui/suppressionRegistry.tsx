'use client';
import {useState} from 'react';
import {Dialog} from './shared';
import {registry} from '../../src/suppression/client';
import {LIVE} from '../../src/live/supabase';
import {fmtPhone} from '../../src/contacts/phones';
import type {RegistryEntry} from '../../src/suppression/rules';
export function SuppressionRegistry(){
 const [open,setOpen]=useState(false),[rows,setRows]=useState<RegistryEntry[]>([]);
 const [search,setSearch]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [more,setMore]=useState(false),[query,setQuery]=useState('');
 const load=async(q:string,before?:number)=>{
  setBusy(true);setError('');setQuery(q);
  if(!before){setRows([]);setMore(false);}
  try{
   if(!LIVE){setError('Registry available only in connected workspaces.');return;}
   const {entries}=await registry<{entries:RegistryEntry[]}>({action:'list',search:q,before});
   setRows(r=>before?[...r,...entries]:entries);setMore(entries.length===100);
  }catch{setError('Unable to load the registry. Check access and database setup.');}
  finally{setBusy(false);}
 };
 const remove=async(row:RegistryEntry)=>{
   if(busy||!window.confirm('Remove the mistaken '+row.source+' restriction for '+fmtPhone(row.phone)+'? Other entries, contact dispositions and carrier blocks stay in place. This may allow calls and texts.'))return;
   setBusy(true);setError('');
   try{
     await registry({action:'remove',id:row.id,phone:row.phone,recordedAt:row.recorded_at});
     await load(query);
   }catch{setError('Could not confirm removal. Refresh before trying again.');}
   finally{setBusy(false);}
 };
 return <><button className="btn" disabled={busy} onClick={()=>{setOpen(true);void load(search);}}>Suppression registry</button>
 {open&&<Dialog title="Suppression registry" wide onClose={()=>setOpen(false)}>
 <p className="hint">Admin only · Calls and texts blocked across Dispatch. Restrictions have no automatic expiration. A number can have multiple recorded sources.</p>
 <form className="ctScope" onSubmit={e=>{e.preventDefault();if(!busy)void load(search);}}>
 <input style={{flex:1}} aria-label="Search registry by phone" placeholder="Search by number or last four" value={search} onChange={e=>setSearch(e.target.value)}/>
 <button className="btn" disabled={busy}>Search</button></form>
 <div role="status">{busy?'Checking…':error||(!rows.length?'No matching restrictions.':'')}</div>
 {!!rows.length&&<div className="tscroll"><table className="qt"><thead><tr><th>Number</th><th>Name</th><th>Reason</th><th>Agent / source</th><th>Recorded</th><th>Correction</th></tr></thead>
 <tbody>{rows.map(r=><tr key={r.id}><td>{fmtPhone(r.phone)}</td><td>{r.contact_name||'—'}</td><td>{r.reason}</td><td>{r.agent} · {r.source}</td><td>{new Date(r.recorded_at).toLocaleString()}</td><td><button className="btn sm" disabled={busy} onClick={()=>void remove(r)}>Remove entry</button></td></tr>)}</tbody>
 </table></div>}
 {more&&<button className="btn" disabled={busy} onClick={()=>void load(query,rows[rows.length-1].id)}>Load more</button>}
 </Dialog>}</>;
}
