'use client';
import { useEffect, useState } from 'react';
import { Dialog } from './shared';
import type { View } from './contactsNext';

const fields = { best:'Best time', signals:'Review', age:'Contact age', st:'State', status:'Status', step:'Next step', last:'Last call', dials:'Dials', added:'Assigned', note:'Latest note',
  phone:'Phone', list:'List', company:'Company', next:'Scheduled', local:'Contact time', confirm:'Confirmation', tries:'Attempts', at:'Presented', reason:'Objection / reason' };
type Field = keyof typeof fields;
const presets: Partial<Record<View, Field[]>> = {
  appt:['next','local','confirm','phone','note'], callback:['next','local','phone','last','note'],
  follow:['step','tries','last','phone','note'], missed:['next','tries','last','phone','note'],
  lost:['at','reason','last','note'], sold:['company','phone','last','note'], past:['status','last','note'],
  working:['st','dials','last','best','note'], fresh:['st','list','phone','age','note'], needs:['status','list','company','note']
};
type Display = { size?: string; columns?: Partial<Record<View, Field[]>>; widths?: Partial<Record<Field,number>> };
export function useContactDisplay(agent: string, view: View) {
  const key = 'dispatch-contact-display-v1-'+agent;
  const [prefs,set] = useState<Display>({});
  const [open,toggle] = useState(false);
  useEffect(()=>{ try { set(JSON.parse(localStorage.getItem(key) || '{}') || {}); } catch { set({}); } },[key]);
  const update = (p: Display) => { set(p); try { localStorage.setItem(key,JSON.stringify(p)); } catch { /* session only */ } };
  const defaults: Field[] = presets[view] ?? ['st','status','step','last','dials','added','note'];
  const all = (Object.keys(fields) as Field[]).filter(f=>!['at','reason','tries','confirm'].includes(f)||defaults.includes(f));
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
  return <Dialog title="Disposition guide" onClose={close}><div className="ctGuide">
    {[
      ['Fresh · No answer · Voicemail','Stay in your pipeline until the existing retry or return rules apply.'],
      ['Callbacks · Appointments','Stay assigned. Scheduled calls show both your time and the contact’s local time.'],
      ['No-show','Keep for recovery. Return after five tries or 14 days without activity.'],
      ['Presented','Follow-ups stay with you. Closed opportunities appear in Lost deals. Sales appear in Clients.'],
      ['Pause','Keep the contact and take it off Today until resumed.'],
      ['Rest · Aged','At eight dials the number rests. The contact stays with you for the next round using the backup if available. Manual rest is 75 days. Untouched contacts with 9+ dials can return after 14 days. Unreached contacts return at 14+ dials. Hardcards never return automatically.'],
      ['Hung up','Keep working the contact. A hang-up alone never sends it back.'],
      ['Not interested','Return to Aged with history and dials. Eligible for reassignment after 75 days. Hardcards stay with you.'],
      ['Do not call','Block the number agency-wide until the owner corrects a mistake. Transfers are not opt-outs.'],
      ['Bad number','Keep for number research. Verify a replacement before calling.']
    ].map(([title,body])=><section key={title}><b>{title}</b><p>{body}</p></section>)}
  </div></Dialog>;
}
