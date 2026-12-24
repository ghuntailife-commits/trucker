// Finds the days and clock times people say on a call ("Tuesday at six", "tomorrow, 6:30", "six twenty in the morning").
// Used to check that a cited turn really names a time, and to point the model at the turns that do. Pure.
// Bare numbers ("six kids") don't count unless something around them makes them a time.
const WORD:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
const TEENS:Record<string,number>={ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19};
const TENS:Record<string,number>={twenty:20,thirty:30,forty:40,fifty:50};
const ONES=Object.keys(WORD).slice(0,9).join('|');
const HOUR='(?:1[0-2]|0?[1-9]|'+Object.keys(WORD).join('|')+')';
const MINS='(?:o.?clock|(?:oh|o)[ -](?:'+ONES+')|(?:'+Object.keys(TENS).join('|')+')(?:[ -](?:'+ONES+'))?|'+Object.keys(TEENS).join('|')+'|[0-5]\\d)';
const DAY='(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow';
const LATE='(?:thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[ -](?:one|two|three))?)';
const lateOf=(s:string)=>TEENS[s]??20+(WORD[s.split(/[ -]/)[1]]??0);
const hourOf=(s:string)=>WORD[s]??Number(s);
function minsOf(s?:string){
  if(!s||/clock/.test(s))return 0;
  if(/^\d/.test(s))return Number(s);
  return s.split(/[ -]/).reduce((n,w)=>n+(TENS[w]??TEENS[w]??WORD[w]??0),0);
}
export type Half='am'|'pm';
export type Clock={/** minutes past twelve, 0 to 719: people often drop am and pm */at:number;/** only when they said it */half?:Half;/** "after six", "off at five": near a time, but not the slot */loose?:true};
export type Said={days:string[];times:number[];clock:Clock[]};

const NOT_COUNT='(?!\\s*(?:%|percent|dollars?|bucks|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|kids?|children|people|times|or so (?:minutes|people)|questions?|things?|of (?:us|them|you)|hundred|thousand|foot|feet|\\d|[-/]\\d|(?:'+Object.keys(WORD).join('|')+')\\b))';
const HALF='(?:\\s?([ap])m\\b)?';
function sentence(text:string):Clock[]{
  const out:Clock[]=[];
  const add=(h:number,m=0,half?:string,loose?:boolean)=>{
    if(h<1||h>12||m<0||m>59)return;
    const c:Clock={at:(h%12)*60+m,...(half?{half:(half+'m') as Half}:{}),...(loose?{loose:true as const}:{})};
    if(!out.some(x=>x.at===c.at&&x.half===c.half&&!x.loose===!c.loose))out.push(c);
  };
  let rest=text;
  // Take the clearest forms first and blank them out, so "6:30 pm" isn't read again as "30".
  // What comes right before says whether it is the slot or only near it.
  const take=(re:RegExp,read:(m:string[],loose:boolean)=>void)=>{
    rest=rest.replace(re,(...a)=>{
      const lead=rest.slice(Math.max(0,(a[a.length-2] as number)-24),a[a.length-2] as number),before=lead+String(a[0]).split(/\s/)[0];
      read(a as string[],[before,lead.trimEnd()].some(before=>/\b(?:after|before|by|till|til|until|since|past|not|from|(?:off|out|home|up|done|shift|work|starts?|ends?|ended|finish(?:es|ed)?) (?:work )?(?:at|around|about))\s*$/.test(before)));
      return ' # ';
    });
  };
  const H=(s:string)=>hourOf(s);
  // Truckers also use the 24-hour clock: "18:30", "at 1830", "eighteen thirty hours".
  const late=(h:number,m:number,l:boolean)=>h>12?add(h-12,m,'p',l):add(12,m,'a',l);
  take(/\b(1[3-9]|2[0-3]|00):([0-5]\d)\b(?: hours)?/g,(m,l)=>late(Number(m[1]),Number(m[2]),l));
  take(/\b(?:at|around|by|about|till|until|after|before) (1[3-9]|2[0-3])([03]0|15|45)\b(?: hours)?(?! ?(?:%|percent|dollars?|bucks|miles|people|feet|pounds|a (?:month|year|week)))|\b(1[3-9]|2[0-3])([03]0|15|45) hours\b/g,(m,l)=>late(Number(m[1]??m[3]),Number(m[2]??m[4]),l));
  take(new RegExp('\\b(?:(?:at|around|by|about|till|until|after|before) ('+LATE+')[ -](hundred|thirty|fifteen|forty[ -]five)\\b(?: hours)?'+NOT_COUNT+'|('+LATE+')[ -](hundred|thirty|fifteen|forty[ -]five) hours\\b)','g'),(m,l)=>late(lateOf(m[1]??m[3]),minsOf((m[2]??m[4]).replace('hundred','')),l));
  take(/\b(1[0-2]|0?[1-9]):([0-5]\d)(?:\s?([ap])m\b)?/g,(m,l)=>add(H(m[1]),Number(m[2]),m[3],l));
  take(new RegExp('\\bhalf past ('+HOUR+')\\b'+HALF,'g'),m=>add(H(m[1]),30,m[2]));
  take(new RegExp('\\bquarter (past|after|of|to|till|before) ('+HOUR+')\\b'+HALF,'g'),m=>{const h=H(m[2]);/past|after/.test(m[1])?add(h,15,m[3]):add(h===1?12:h-1,45,m[3])});
  take(new RegExp('\\b(five|ten|twenty|twenty[ -]five) (past|after|till|before) ('+HOUR+')\\b'+HALF,'g'),m=>{const h=H(m[3]),n=minsOf(m[1]);/past|after/.test(m[2])?add(h,n,m[4]):add(h===1?12:h-1,60-n,m[4])});
  take(/\b(?:12 ?|twelve )?(?:noon|midday)\b/g,()=>add(12,0,'p'));
  take(/\b(?:12 ?|twelve )?midnight\b/g,()=>add(12,0,'a'));
  take(new RegExp('\\b('+HOUR+')(?:[ -]|(?=o.?clock))('+MINS+')\\b'+NOT_COUNT+HALF,'g'),(m,l)=>add(H(m[1]),minsOf(m[2]),m[3],l));
  take(new RegExp('\\b('+HOUR+')\\s?([ap])m\\b','g'),(m,l)=>add(H(m[1]),0,m[2],l));
  take(new RegExp('\\b('+HOUR+')[- ]?ish\\b','g'),m=>add(H(m[1]),0,undefined,true));
  // "at six", "around 6", "six works", "six or seven", or right beside a day.
  take(new RegExp('\\b(?:at|around|by|about|before|after|till|until|say|make it)\\s+('+HOUR+')\\b'+NOT_COUNT+'(?:\\s+or\\s+('+HOUR+')\\b'+NOT_COUNT+')?','g'),(m,l)=>{add(H(m[1]),0,undefined,l);if(m[2])add(H(m[2]),0,undefined,l)});
  take(new RegExp('\\b('+HOUR+')\\s+or\\s+('+HOUR+')\\b'+NOT_COUNT,'g'),m=>{add(H(m[1]));add(H(m[2]))});
  take(new RegExp('\\b(?:'+DAY+')(?:\\s+(?:evening|morning|afternoon|night))?[, ]+('+HOUR+')\\b'+NOT_COUNT,'g'),m=>add(H(m[1])));
  take(new RegExp('\\b('+HOUR+')\\s+(?:on\\s+)?(?:'+DAY+')\\b','g'),m=>add(H(m[1])));
  take(new RegExp('\\b('+HOUR+')\\s+(?:in the (?:evening|morning|afternoon)|at night|on the dot|sharp|works?|is (?:good|fine|better|perfect)|sounds good|would (?:work|be))\\b','g'),(m,l)=>add(H(m[1]),0,undefined,l));
  // A sentence that is only an hour: "Seven."
  take(new RegExp('^\\s*('+HOUR+')\\s*$','g'),m=>add(H(m[1])));
  // "Six in the morning", "tonight at six": the part of the day belongs to the time when the sentence has one of each.
  const parts=[...new Set([...text.replace(/\bgood (?:morning|afternoon|evening|night)\b/g,'').matchAll(/\b(?:morning|afternoon|evening|night|tonight)\b/g)].map(m=>m[0]==='morning'?'am':'pm'))] as Half[];
  if(parts.length===1&&out.length===1)out[0].half??=parts[0];
  return out;
}
export function saidTimes(line:string):Said{
  const t=line.replace(/^(?:Agent|Contact):\s*/,'').toLowerCase().replace(/’/g,"'").replace(/\b([ap])\.\s?m\b\.?/g,'$1m');
  const days=[...new Set([...t.matchAll(new RegExp('\\b(?:'+DAY+')\\b','g'))].map(m=>m[0]==='tonight'?'today':m[0]))];
  const clock=t.split(/[.?!;]+(?=\s|$)/).flatMap(sentence).filter((c,i,all)=>all.findIndex(x=>x.at===c.at&&x.half===c.half&&!x.loose===!c.loose)===i);
  return {days,times:[...new Set(clock.map(c=>c.at))],clock};
}
/** The same clock time, unless one says morning and the other says evening. */
export const sameClock=(a:Clock,b:Clock)=>!a.loose&&!b.loose&&a.at===b.at&&(!a.half||!b.half||a.half===b.half);
/** "Tomorrow" and "Tuesday" can be the same day, so only two different weekdays, or today and tomorrow, disagree. */
export function daysConflict(a:string[],b:string[]){
  const relative=(d:string)=>d==='today'||d==='tomorrow';
  return [true,false].some(k=>{
    const x=a.filter(d=>relative(d)===k),y=b.filter(d=>relative(d)===k);
    return x.length>0&&y.length>0&&!x.some(d=>y.includes(d));
  });
}
/** True when what was said back can be the agreed slot: a shared clock time, and no different day. */
export function sameSlot(said:Said,agreed:Said){
  return said.clock.some(a=>agreed.clock.some(b=>sameClock(a,b)))&&!daysConflict(said.days,agreed.days);
}
