import {expect,it} from 'vitest';
import {coverage,longestGap} from '../src/coach/showCall';
import {revisionOf} from '../src/reports/showInsights';
const say=(words:number,turns=6)=>Array.from({length:turns},(_,i)=>(i%2?'Contact: ':'Agent: ')+Array(Math.round(words/turns)).fill('word').join(' '));
const timed=(spans:[number,number][],o={})=>({data:{object:{dialogue:spans.map(([start,end])=>({content:'x',start,end})),...o}}});
it('has no jump at 90 seconds or any other length',()=>{
 for(const s of [60,89,90,91,120])expect(coverage({},say(60),s),String(s)).toBe('ok');
 let last='ok',changes=0;
 for(let s=1;s<1200;s++){const now=coverage({},say(120),s);if(now!==last){changes++;last=now}}
 expect(changes).toBe(1);
});
it('does not take silence, holds or a slow talker for missing words',()=>{
 expect(coverage({},say(210),300)).toBe('ok');                                                  // three of five minutes on hold
 expect(coverage(timed([[0,20],[21,40],[400,430],[431,470]]),say(200,4),480)).toBe('ok');        // six quiet minutes in the middle
 expect(coverage(timed([[0,30],[31,60],[61,90],[91,120]]),say(110,4),125)).toBe('ok');           // 55 words a minute
});
it('calls it incomplete only when something shows words are missing',()=>{
 expect(coverage(timed([[0,60],[61,120],[121,180]]),say(45,3),185)).toBe('incomplete');          // three minutes of talk, 45 words
 expect(coverage({data:{object:{dialogue:[{}],duration:100}}},say(200),400)).toBe('incomplete'); // 100 seconds of audio for a 400 second call
 for(const status of ['in-progress','failed','absent'])expect(coverage({data:{object:{status}}},say(200),60)).toBe('incomplete');
 expect(coverage({data:{object:{status:'completed',duration:290,dialogue:[]}}},say(200),300)).toBe('ok');
});
it('says when it cannot tell',()=>{
 expect(coverage({},say(60),600)).toBe('unclear');
 expect(coverage(timed([[0,30],[31,60]]),say(150,2),400)).toBe('unclear');                       // dense, then five minutes with nothing
 expect(coverage({},say(60))).toBe('unmeasured');
});
it('fingerprints the words, not the number of turns',()=>{
 const a=['Agent: Six?','Contact: Yes.'];
 expect(revisionOf(a)).toBe(revisionOf([...a]));
 for(const b of [['Agent: Six?','Contact: No.'],['Agent: Six?'],['Contact: Six?','Agent: Yes.'],['Contact: Yes.','Agent: Six?']])expect(revisionOf(b)).not.toBe(revisionOf(a));
});
it('marks a long quiet middle without calling it missing',()=>{
 const thin=timed([[0,8],[10,18],[580,588],[590,598]]),held=timed([[0,60],[61,120],[420,480],[481,560]]);
 expect(coverage(thin,say(40,4),600)).toBe('ok');expect(longestGap(thin,600)).toBe(562);      // could be a hold or lost words
 expect(coverage(held,say(400,4),565)).toBe('ok');expect(longestGap(held,565)).toBe(300);
 expect(longestGap(timed([[0,30],[60,90],[100,200]]),210)).toBeUndefined();                    // ordinary pauses
 expect(longestGap({},600)).toBeUndefined();                                                   // no turn times, nothing to say
});
