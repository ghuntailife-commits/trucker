// Made-up calls for the AI Calibration prototype. Every person, call and AI answer here is invented. Nothing is read from
// or saved to Dispatch, and no AI is asked.
import type { Cue } from '../reports/showInsights';
import { exampleDialogue } from '../../app/ui/showInsights';
import type { Holdout,Locked,Waiting } from './holdout';
import type { Answer,Mode,Pick,Prediction,Review,Why } from './score';

/** The six to start with: they decide whether an appointment was really set, and two of them are over the unknown limit. */
export const FOCUS:Cue[]=['agree','repeat','confirm','ask','promise','recap'];
export type Line={agent:boolean;text:string;at:number};
export type DemoCall={id:string;name:string;day:string;secs:number;quality:'Clear'|'Some gaps';shown:boolean;notice:string;lines:Line[];ai:Record<string,Partial<Record<Cue,Prediction>>>};
export const VERSIONS=[
  {id:'v3',name:'Version 3',day:'Dec 21',note:'First separate behaviors',cost:.0141},
  {id:'v4',name:'Version 4',day:'Dec 23',note:'Stricter evidence checks',cost:.0127}
] as const;
export type Version=typeof VERSIONS[number]['id'];
export const LATEST:Version='v4';

/** Times estimated from the number of words. */
export function timed(raw:string[]):{lines:Line[];secs:number}{
  let at=2;
  const lines=raw.map(s=>{const agent=/^(?:A\||Agent:)/.test(s),text=s.replace(/^(?:[AC]\||(?:Agent|Contact):)\s*/,''),l={agent,text,at:Math.round(at)};at+=text.split(' ').length/2.5+1.1;return l});
  return {lines,secs:Math.round(at)};
}
const y=(...turns:number[]):Prediction=>({state:'yes',turns}),n:Prediction={state:'no',turns:[]},u:Prediction={state:'unknown',turns:[]};
type Six=[Prediction,Prediction,Prediction,Prediction,Prediction,Prediction];
const six=(p:Six)=>Object.fromEntries(FOCUS.map((k,i)=>[k,p[i]])) as Partial<Record<Cue,Prediction>>;
const call=(i:number,day:string,shown:boolean,notice:string,raw:string,v4:Six,v3:Six,quality:DemoCall['quality']='Clear'):DemoCall=>
  ({id:'b'+i,name:'Call '+i,day,shown,notice,quality,...timed(raw.trim().split('\n')),ai:{v4:six(v4),v3:six(v3)}});

export const BATCH:DemoCall[]=[
call(1,'Dec 9',true,'Booked 2 days ahead',`
A|Hi, this is Jordan with the union benefits office. Did I catch you at an okay time?
C|Yeah, I'm just parked for lunch. What's this about?
A|Your local set up some no-cost benefits, and I'm the one who goes over them with each member. It takes about twenty minutes on video.
C|Okay. I think I got a card in the mail about that.
A|That's the one. Does Thursday at six work for you?
C|Thursday at six, yeah, that works. I'm home by five.
A|Great, Thursday at six it is. Will anyone else be on with you?
C|My wife might sit in.
A|Perfect. I hold that time just for you two, so can I count on you to be there?
C|Yep, we'll be there.
A|So that's Thursday at six. I'll text you the link tonight. Just tap it when it's time.
C|Sounds good. Talk to you then.`,
[y(5,6),y(5,6),y(6,7),y(9),y(10),y(11)],[y(5,6),n,y(6,7),y(9),y(10),y(11)]),
call(2,'Dec 9',false,'Booked same day',`
A|Hey, it's Jordan from the union benefits office. How's the road treating you?
C|Long day. I'm about an hour from the yard.
A|I'll be quick. I need to go over the benefits your local set up for you. Would tonight at seven work?
C|Uh, yeah, I guess that's okay. If I'm back by then.
A|Awesome, I'll put you down for seven tonight.
C|Alright.
A|You'll get a text from me with a link. Tap it at seven and we'll be on video together.
C|Okay, sure.
A|Talk to you tonight.`,
[y(3,4),n,y(4,5),n,n,y(7)],[y(3,4),y(5,6),y(4,5),n,y(6),y(7)]),
call(3,'Dec 10',true,'Booked 1 day ahead',`
A|Hi, Jordan with the union benefits office. You sent in a card about the member benefits.
C|Right, my buddy told me to. What do you need from me?
A|Just twenty minutes on video. I've got tomorrow at five or tomorrow at seven thirty.
C|Seven thirty's better. I don't get done until six.
A|Seven thirty tomorrow, you got it. Anything that could get in the way?
C|My daughter has practice but her mom's taking her.
A|Good. Is it fair to say you'll be on at seven thirty?
C|I'll be there. I'm writing it on my hand right now.
A|Ha, that works. If anything changes, call me at this number and we'll move it.
C|Will do.`,
[n,n,y(4,5),y(7),y(8),u],[y(3,4),n,y(4,5),y(7),y(8),y(9)]),
call(4,'Dec 10',false,'Booked 2 days ahead',`
A|Hi, this is Jordan with the union benefits office. Is this a bad time?
C|I've got a minute.
A|Your local has some benefits that never got explained to you. I'd like to walk you through them on video.
C|Is this the life insurance thing?
A|That's one part. There's also a no-cost accident benefit and a will kit. Does Friday at six work?
C|Six is fine for a call, but I need eight if we're doing the video.
A|Okay, so Friday then.
C|Friday, yeah. Eight's when the kids are down.
A|Got it. I'll text you a link. Friday at six, just tap the link and we'll get started.
C|Uh huh.
A|And can I count on you to be there?
C|I should be able to, unless they call me in.`,
[y(5,6),n,y(8,9),y(11),n,y(9)],[y(5,6),y(6),y(8,9),y(11),y(12),y(9)]),
call(5,'Dec 11',true,'Booked 3 days ahead',`
A|Hey, Jordan with the union benefits office. How are you doing today?
C|Can't complain. Who's this again?
A|Jordan. I handle the benefits your local put in place. I just need a few minutes on video to get you set up.
C|Okay. When?
A|What does your Tuesday look like, say noon?
C|I'm on break at noon. That'd work.
A|Perfect. You'd join from your phone. Do you have good signal at work?
C|Yeah, it's fine in the break room.
A|Great. So you're all set for Tuesday at noon. Can you say that back so I know I didn't mumble?
C|Tuesday at noon, break room, on my phone.
A|You nailed it. Look for my text, and tap the link Tuesday at noon.
C|I will. I'll be ready for you.
A|Appreciate you. Drive safe.`,
[y(5,6),y(9,10),y(6,9),n,u,y(11)],[y(5,6),y(9,10),y(6,9),y(9),y(12),y(11)]),
call(6,'Dec 11',false,'Booked 1 day ahead',`
A|Hi, Jordan here from the union benefits office. Did you get my message yesterday?
C|I did, I just haven't had time to call back.
A|No problem. Can we get you on for tomorrow at four?
C|Tomorrow at four is my son's game. I can't miss that one.
A|I get it. What about after, around seven?
C|Let me check with my wife and get back to you.
A|I'll pencil you in for seven, and if it doesn't work, just text me.
C|Okay.
A|I'll send the link tomorrow. Seven o'clock.
C|Alright, bye.`,
[u,y(3,4),y(8,9),n,n,y(9)],[y(5,8),y(3,4),y(8,9),n,n,y(9)]),
call(7,'Dec 12',true,'Booked 2 days ahead',`
A|This is Jordan with the union benefits office. I'm calling about the card you mailed in.
C|Oh good, I was wondering when somebody would call.
A|I'd love to go through it with you. Do you have Saturday morning open, maybe ten?
C|Saturday I sleep in. Could you do eleven?
A|Eleven works. Saturday at eleven.
C|Okay, Saturday at eleven. I'll put it in my phone.
A|Is your husband going to join us?
C|He'll be here, yeah.
A|Good. I set that time aside for you. You're not going to leave me hanging, are you?
C|No ma'am. You can count on me.
A|Alright. I'll text the link Saturday morning. Reply yes when you see it, and tap it at eleven.
C|Will do.`,
[n,y(5,6),y(4,5),n,y(10),y(11)],[y(3,4),y(5,6),y(4,5),y(9),y(10),u]),
call(8,'Dec 12',false,'Booked 4 days ahead',`
A|Hi, Jordan with the union benefits office. I'm following up on your member benefits.
C|Okay, go ahead.
A|Every member gets a no-cost accident benefit, and I name the beneficiary with you. It's quick.
C|I already have insurance through work.
A|Most folks do. This sits on top and there's no cost for that part. Would Monday at eight work to go over it?
C|Yeah, sure, whatever works.
A|Monday at eight. Do you have something to write with?
C|I'm driving, so no.
A|I'll text it to you. Will you be there Monday?
C|Probably. I'll try.
A|Okay, look for my text.`,
[y(5,6),n,y(6,7),y(9),n,n],[y(5,6),n,y(6,7),y(9),y(10),y(11)],'Some gaps')
];
export type Mine={answer:Answer;turns:number[];why?:Why;note?:string};
export type Done=Partial<Record<Cue,Mine>>;
const yes=(...turns:number[]):Mine=>({answer:'yes',turns}),no:Mine={answer:'no',turns:[]};
const mine=(a:Mine[]):Done=>Object.fromEntries(FOCUS.map((k,i)=>[k,a[i]]));
/** Calls already finished when the prototype opens. */
export const DONE:Record<string,Done>={
  b1:mine([yes(5,6),yes(5,6),yes(6,7),yes(9),yes(10),yes(11)]),
  b2:mine([yes(3,4),no,yes(4,5),no,no,yes(7)]),
  b3:mine([no,no,yes(4,5),yes(7),yes(8),no])
};

// History for the dashboard: scripted calls with known answers, and invented AI mistakes at a different rate per behavior.
const rnd=(s:string)=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);h=Math.imul(h^h>>>15,2246822507);h=Math.imul(h^h>>>13,3266489909);return ((h^h>>>16)>>>0)/4294967296};
//                        misses, false yeses, unknowns, wrong lines
const SLIPS:Record<Version,Partial<Record<Cue,[number,number,number,number]>>>={
  v3:{agree:[.05,.24,.03,.08],repeat:[.04,.2,.02,.05],confirm:[.12,.2,.12,.1],ask:[.05,.02,.02,.02],promise:[.03,.03,.02,.02],recap:[.1,.18,.12,.1]},
  v4:{agree:[.05,.04,.05,.03],repeat:[.17,.02,.04,.02],confirm:[.1,.07,.24,.05],ask:[.03,.02,.02,.02],promise:[.3,.02,.06,.02],recap:[.08,.1,.27,.06]}
};
function predict(id:string,key:Cue,truth:number[]|null,lines:number,v:Version):Prediction{
  const [miss,extra,unknown,cite]=SLIPS[v][key]??[.08,.06,.1,.05],r=rnd(id+key+'u');
  if(r<unknown)return {state:'unknown',turns:[]};
  if(truth)return rnd(id+key+'m')<miss?{state:'no',turns:[]}:{state:'yes',turns:rnd(id+key+'c')<cite?[Math.max(1,Math.min(...truth)-2)]:truth};
  return rnd(id+key+'f')<extra?{state:'yes',turns:[Math.max(2,lines-2)]}:{state:'no',turns:[]};
}
export type Old={call:DemoCall;mode:Mode;pick:Pick;at:number;mine:Done};
const DAY=864e5,NOW=Date.UTC(2026,11,16,17);
function build(i:number){
  const {lines,findings}=exampleDialogue(i),id='h'+i,truth=(k:Cue)=>findings.find(f=>f.key===k)?.turns??null;
  const t=timed(lines),d=new Date(NOW-(8+i%60)*DAY);
  const c:DemoCall={id,name:'Call '+(100+i),day:d.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}),shown:rnd(id+'s')<(truth('promise')?.7:.52),notice:['Booked same day','Booked 1 day ahead','Booked 3 days ahead'][i%3],quality:i%9===4?'Some gaps':'Clear',...t,
    ai:Object.fromEntries(VERSIONS.map(v=>[v.id,Object.fromEntries(FOCUS.map(k=>[k,predict(id,k,truth(k),lines.length,v.id)]))]))};
  return {c,truth};
}
export const HISTORY:Old[]=Array.from({length:104},(_,i)=>{
  const {c,truth}=build(i),mode:Mode=i<84?'blind':'assisted',pick:Pick=i<68?'holdout':i<84?'targeted':'random';
  const done:Done={};
  for(const k of FOCUS){
    const t=truth(k),ai=c.ai[LATEST][k]!,r=rnd(c.id+k+'h');
    // Seeing the AI's answer first pulls some judgments toward it. Made up here to show what the check looks for.
    if(mode==='assisted'&&ai.state!=='unknown'&&r<.55)done[k]={answer:ai.state,turns:ai.turns};
    else done[k]=r>.975?{answer:'unsure',turns:[]}:r>.962?{answer:'insufficient',turns:[]}:t?{answer:'yes',turns:t}:{answer:'no',turns:[]};
  }
  return {call:c,mode,pick,at:NOW-(i%14)*DAY,mine:done};
});
/** Calls nobody has reviewed, for a new batch. */
export const POOL:DemoCall[]=Array.from({length:60},(_,i)=>build(110+i).c);
/** Made up, so each call is a different person. */
export const waitingOf=(c:DemoCall):Waiting=>({call:c.id,household:'home-'+c.id});
/** The finished official check of the newest version, set before its first review. */
export const HOLDOUT:Holdout={version:LATEST,behaviors:FOCUS,calls:HISTORY.filter(h=>h.pick==='holdout').map(h=>waitingOf(h.call)),at:NOW-20*DAY};
export const HOLDOUT_ROWS:Locked[]=HISTORY.filter(h=>h.pick==='holdout').flatMap(h=>FOCUS.map(k=>({call:h.call.id,behavior:k,answer:h.mine[k]!.answer,turns:h.mine[k]!.turns,mode:h.mode,at:h.at,shown:h.at+1})));
/** Every judgment as it would be saved: one row each, no words from the call. */
export const rows=(old:Old[]):Review[]=>old.flatMap(o=>FOCUS.flatMap(k=>o.mine[k]?[{call:o.call.id,behavior:k,answer:o.mine[k]!.answer,turns:o.mine[k]!.turns,mode:o.mode,pick:o.pick,phase:'initial' as const,at:o.at}]:[]));
