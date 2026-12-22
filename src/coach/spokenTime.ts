// Finds the days and clock times people say on a call ("Tuesday at six", "tomorrow, 6:30"). Used to check that a cited
// turn really names a time, and to point the model at the turns that do. Pure, tested in test/spokenTime.test.ts.
// Bare numbers ("six kids") don't count unless something around them makes them a time.
const WORD:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
const HOUR='(?:1[0-2]|0?[1-9]|'+Object.keys(WORD).join('|')+')';
const MINS='(?:thirty|fifteen|forty[- ]five|o.?clock)';
const DAY='(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow';
const hourOf=(s:string)=>WORD[s]??Number(s);
const minsOf=(s?:string)=>!s?0:/^\d/.test(s)?Number(s):/thirty/.test(s)?30:/fifteen/.test(s)?15:/forty/.test(s)?45:0;

export type Said={days:string[];/** minutes past twelve, 0 to 719: people drop am and pm */times:number[]};
export function saidTimes(line:string):Said{
  const t=line.replace(/^(?:Agent|Contact):\s*/,'').toLowerCase().replace(/’/g,"'").replace(/\b([ap])\.\s?m\b\.?/g,'$1m');
  const days=[...new Set([...t.matchAll(new RegExp('\\b(?:'+DAY+')\\b','g'))].map(m=>m[0]==='tonight'?'today':m[0]))];
  const times=new Set<number>();
  const add=(h:number,m=0)=>{if(h>=1&&h<=12&&m>=0&&m<60)times.add((h%12)*60+m)};
  let rest=t;
  // Take the clearest forms first and blank them out, so "6:30 pm" isn't read again as "30".
  const take=(re:RegExp,read:(m:RegExpMatchArray)=>void)=>{rest=rest.replace(re,(...a)=>{read(a as unknown as RegExpMatchArray);return ' # '})};
  take(/\b(1[0-2]|0?[1-9]):([0-5]\d)(?:\s?[ap]m\b)?/g,m=>add(Number(m[1]),Number(m[2])));
  take(new RegExp('\\bhalf past ('+HOUR+')\\b','g'),m=>add(hourOf(m[1]),30));
  take(new RegExp('\\bquarter (past|after|to|till) ('+HOUR+')\\b','g'),m=>{const h=hourOf(m[2]);/past|after/.test(m[1])?add(h,15):add(h===1?12:h-1,45)});
  take(/\b(?:noon|midday)\b/g,()=>add(12));
  take(new RegExp('\\b('+HOUR+')[ -]?('+MINS+')(?:\\s?[ap]m\\b)?','g'),m=>add(hourOf(m[1]),minsOf(m[2])));
  take(new RegExp('\\b('+HOUR+')\\s?[ap]m\\b','g'),m=>add(hourOf(m[1])));
  const notCount='(?!\\s*(?:%|percent|dollars?|bucks|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|kids?|children|people|times|or so (?:minutes|people)|questions?|things?|of (?:us|them|you)|hundred|thousand|\\d|[-/]\\d))';
  // "at six", "around 6", "six works", "six or seven", or right beside a day.
  take(new RegExp('\\b(?:at|around|by|about|before|after|say|make it)\\s+('+HOUR+')\\b'+notCount+'(?:\\s+or\\s+('+HOUR+')\\b'+notCount+')?','g'),m=>{add(hourOf(m[1]));if(m[2])add(hourOf(m[2]))});
  take(new RegExp('\\b('+HOUR+')\\s+or\\s+('+HOUR+')\\b'+notCount,'g'),m=>{add(hourOf(m[1]));add(hourOf(m[2]))});
  take(new RegExp('\\b(?:'+DAY+')(?:\\s+(?:evening|morning|afternoon|night))?[, ]+('+HOUR+')\\b'+notCount,'g'),m=>add(hourOf(m[1])));
  take(new RegExp('\\b('+HOUR+')\\s+(?:on\\s+)?(?:'+DAY+')\\b','g'),m=>add(hourOf(m[1])));
  take(new RegExp('\\b('+HOUR+')\\s+(?:in the (?:evening|morning|afternoon)|at night|works?|is (?:good|fine|better|perfect)|sounds good|would (?:work|be))\\b','g'),m=>add(hourOf(m[1])));
  // A sentence that is only an hour: "Seven."
  take(new RegExp('(?<=^\\s*|[.?!]\\s+)('+HOUR+')(?=\\s*(?:[.?!]|$))','g'),m=>add(hourOf(m[1])));
  return {days,times:[...times]};
}
const WEEKDAY=/day$/;
/** True when what was said back can be the agreed slot: at least one shared clock time, and no different day.
 *  "Tomorrow" and "Tuesday" can be the same day, so only two different weekdays, or today and tomorrow, disagree. */
export function sameSlot(said:Said,agreed:Said){
  if(!said.times.some(t=>agreed.times.includes(t)))return false;
  const kind=(d:string)=>d==='today'||d==='tomorrow'?'relative':WEEKDAY.test(d)?'weekday':'';
  for(const k of ['relative','weekday']){
    const a=said.days.filter(d=>kind(d)===k),b=agreed.days.filter(d=>kind(d)===k);
    if(a.length&&b.length&&!a.some(d=>b.includes(d)))return false;
  }
  return true;
}
