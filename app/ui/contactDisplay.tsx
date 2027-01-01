'use client';
import { useEffect, useState } from 'react';
import { Dialog } from './shared';
import type { View } from './contactsNext';

const fields = { best:'Best time', signals:'Review', age:'Contact age', st:'State', status:'Status', step:'Next step', last:'Last call', dials:'Dials', added:'Assigned', note:'Latest note',
  phone:'Phone', list:'List', company:'Company', next:'Scheduled', local:'Contact time', confirm:'Confirmation', tries:'Attempts', at:'Presented', reason:'Objection / reason', badnum:'Bad number', badat:'Marked bad', using:'Number in use', linkedin:'LinkedIn', dncat:'Marked', dncfix:'Can be fixed until' };
type Field = keyof typeof fields;
const presets: Partial<Record<View, Field[]>> = {
  appt:['next','local','confirm','phone','note'], callback:['next','local','phone','last','note'],
  follow:['step','tries','last','phone','note'], missed:['next','tries','last','phone','note'],
  lost:['at','reason','last','note'], sold:['company','phone','last','note'], past:['status','last','note'],
  working:['st','dials','last','best','note'], fresh:['st','list','phone','age','note'], needs:['status','list','company','note'],
  bad:['badnum','badat','using','linkedin','note'], dnc:['dncat','dncfix','phone','list','note']
};
type Display = { size?: string; columns?: Partial<Record<View, Field[]>>; widths?: Partial<Record<Field,number>> };
export function useContactDisplay(agent: string, view: View) {
  const key = 'dispatch-contact-display-v1-'+agent;
  const [prefs,set] = useState<Display>({});
  const [open,toggle] = useState(false);
  useEffect(()=>{ try { set(JSON.parse(localStorage.getItem(key) || '{}') || {}); } catch { set({}); } },[key]);
  const update = (p: Display) => { set(p); try { localStorage.setItem(key,JSON.stringify(p)); } catch { /* session only */ } };
  const defaults: Field[] = presets[view] ?? ['st','status','step','last','dials','added','note'];
  const all = (Object.keys(fields) as Field[]).filter(f=>!['at','reason','tries','confirm','badnum','badat','using','linkedin','dncat','dncfix'].includes(f)||defaults.includes(f));
  const columns = (prefs.columns?.[view] ?? defaults).filter(f=>all.includes(f));
  const save = (v: Field[]) => update({...prefs, columns:{...prefs.columns,[view]:v}});
  const shift = (i:number, n:number) => { const a=columns.slice(); a.splice(i+n,0,...a.splice(i,1)); save(a); };
  return { columns, fields, size:prefs.size ?? 'standard', widths:prefs.widths,
    resize:(f:Field,width:number)=>update({...prefs,widths:{...prefs.widths,[f]:Math.min(520,Math.max(68,width))}}),
    control:<button className="btn" onClick={()=>toggle(true)}>Display</button>,
    dialog:open && <Dialog title="Table display" onClose={()=>toggle(false)}>
      <div className="ctOptions"><div className="seg">{['compact','standard','comfortable'].map(s=><button key={s} className={(prefs.size??'standard')===s?'on':''} onClick={()=>update({...prefs,size:s})}>{s}</button>)}</div>
      <p className="hint">Choose columns for this view. Contact stays first. Drag a header edge to resize.</p>
      {[...columns,...all.filter(f=>!columns.includes(f))].map((f,i)=><div key={f}><label><input type="checkbox" checked={columns.includes(f)} onChange={e=>save(e.target.checked?[...columns,f]:columns.filter(a=>a!==f))}/>{fields[f]}</label>
        {i<columns.length && <><button className="btn sm" aria-label={'Move '+fields[f]+' left'} disabled={!i} onClick={()=>shift(i,-1)}>↑</button>
        <button className="btn sm" aria-label={'Move '+fields[f]+' right'} disabled={i===columns.length-1} onClick={()=>shift(i,1)}>↓</button></>}</div>)}
      <div><button className="btn" onClick={()=>update({...prefs,widths:{},columns:{...prefs.columns,[view]:defaults}})}>Reset columns</button><button className="btn primary" onClick={()=>toggle(false)}>Done</button></div></div>
    </Dialog> };
}
export function ContactGuide({close}:{close:()=>void}) {
  return <Dialog title="Contacts guide" onClose={close}><div className="ctGuide">
    {[
      ['Overview','Choose a card to open its work view. The seven-day chart follows your selected deck and lists.'],
      ['Work views','Find appointments, callbacks, no-shows, follow-ups, lost deals and clients. All records includes contacts outside the active view.'],
      ['Review flags','Select a flag to filter the table. A shared number can belong to a household. Check the record before making changes.'],
      ['Bad numbers','Every contact with a number you marked bad and have not replaced, even when the backup took over. Open one and type the right number when you find it.'],
      ['Do Not Call','Contacts you marked stay here for 3 days. Marked by mistake? Open the contact and take it off with a short reason. After that only George can.'],
      ['Display','Choose columns, change their order and adjust row density for the current view.'],
      ['Saved filters','Save searches you use often and reopen them from the toolbar.'],
      ['Record panel','Select a contact to review notes and history. Expand the panel for more room.']
    ].map(([title,body])=><section key={title}><b>{title}</b><p>{body}</p></section>)}
  </div></Dialog>;
}
