// What Coaching may say about one agent's booking calls. Same reviewed calls and same safeguards as Show Patterns.
// It reports counts and points at the agent's own calls. It never scores a person or predicts who will show.
import { comparison,cues,has,known,type Cue,type Reviewed } from './showInsights';

/** Behaviors whose detection passed the gate in src/coach/showValidation.ts on hand-labeled calls. None have yet, so
 *  Coaching gets nothing. Add one only with the validation report that supports it, and George's OK. */
export const COACHING_READY:readonly Cue[]=[];

export type CoachingItem={key:Cue;group:string;name:string;
  /** calls where it was seen, out of calls where we could tell */used:number;usable:number;unverified:number;
  /** by month booked, oldest first, for progress over time */months:{month:string;used:number;usable:number}[];
  /** the agent's own calls: turns to show, and calls to look at where it wasn't seen */examples:{id:string;turns:number[];shown:boolean}[];missed:string[];
  /** show-rate gap with and without it, only when both sides are big enough. An association, not a cause. */gap:{value:number;lo:number;hi:number;early:boolean}|null};

export function coachingItems(rows:Reviewed[],ready:readonly Cue[]=COACHING_READY):CoachingItem[]{
  return cues.filter(c=>ready.includes(c[0])&&c[4].includes('A')).map(([key,group,name])=>{
    const usable=rows.filter(r=>known(r,key)),used=usable.filter(r=>has(r,key));
    const months=new Map<string,{used:number;usable:number}>();
    for(const r of usable){
      const at=r.sample.source?.booked;
      if(!at)continue;
      const m=new Date(at).toISOString().slice(0,7),x=months.get(m)??{used:0,usable:0};
      x.usable++;if(has(r,key))x.used++;
      months.set(m,x);
    }
    const c=comparison(rows,key);
    return {key,group,name,used:used.length,usable:usable.length,unverified:rows.length-usable.length,
      months:[...months].sort(([a],[b])=>a<b?-1:1).map(([month,x])=>({month,...x})),
      examples:used.map(r=>({id:r.id,turns:r.findings.find(f=>f.key===key)!.turns,shown:r.sample.shown})),
      missed:usable.filter(r=>!has(r,key)).map(r=>r.id),
      gap:c.large&&c.gap!=null&&c.lo!=null&&c.hi!=null?{value:c.gap,lo:c.lo,hi:c.hi,early:c.early}:null};
  });
}
