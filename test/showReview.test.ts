// What the screen sends, and how it treats each answer.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {reviewAccess,reviewOne} from '../src/live/showReview';
import {ShowInsights} from '../app/ui/showInsights';
import {REVIEW_CONSENT,revisionOf,type Case} from '../src/reports/showInsights';
const h=vi.hoisted(()=>({session:{access_token:'t'} as object|null}));
vi.mock('../src/live/supabase',()=>({LIVE:true,db:()=>({auth:{getSession:async()=>({data:{session:h.session}})}})}));
const row={id:'e1',lines:['Agent: private words','Contact: more words'],sample:{source:{booked:5,logIndex:2}}} as unknown as Case;
const net=vi.fn(),signal=new AbortController().signal;
const reply=(status:number,body:unknown)=>net.mockResolvedValueOnce(new Response(JSON.stringify(body),{status}));
beforeEach(()=>{net.mockReset();h.session={access_token:'t'};vi.stubGlobal('fetch',net)});
afterEach(()=>vi.unstubAllGlobals());
it('counts anything but a clear yes as off',async()=>{
 for(const [status,body] of [[200,{on:false}],[200,{}],[200,{on:'true'}],[403,{on:true}],[500,{}]] as const){reply(status,body);expect(await reviewAccess('a',signal)).toBe(false)}
 net.mockRejectedValueOnce(Error('offline'));expect(await reviewAccess('a',signal)).toBe(false);
 h.session=null;expect(await reviewAccess('a',signal)).toBe(false);
 h.session={access_token:'t'};reply(200,{on:true});expect(await reviewAccess('a',signal)).toBe(true);
});
it('sends where the call is and the consent, never what was said',async()=>{
 const reading={turns:2,clientShare:.5,longestAgentRun:2,findings:[]};
 reply(200,{reading,rev:revisionOf(row.lines)});
 expect(await reviewOne('a',row,signal)).toEqual(reading);
 const body=String(net.mock.calls[0][1].body);
 expect(JSON.parse(body)).toEqual({agent:'a',id:'e1',consent:REVIEW_CONSENT,booked:5,index:2});
 expect(body).not.toContain('words');
 expect(body).not.toContain('again');
 // A paid answer that couldn't be saved says so.
 reply(200,{reading,rev:revisionOf(row.lines),unsaved:true});expect(await reviewOne('a',row,signal)).toEqual({...reading,unsaved:true});
});
it('skips one call with its reason, and stops for the rest',async()=>{
 reply(200,{skipped:true,reason:'timeout'});expect(await reviewOne('a',row,signal)).toBe('timeout');
 reply(200,{skipped:true,reason:'toString'});expect(await reviewOne('a',row,signal)).toBe('invalid');
 for(const [status,text] of [[503,'disabled'],[403,'unavailable'],[429,'limit'],[502,'interrupted']] as const){reply(status,{});await expect(reviewOne('a',row,signal)).rejects.toThrow(text)}
 // same number of turns, different words
 for(const rev of [undefined,revisionOf(['Agent: private words','Contact: other words'])]){reply(200,{reading:{turns:2},rev});await expect(reviewOne('a',row,signal)).rejects.toThrow('changed')}
});
it('draws nothing on the live site until the server says this agent is on',()=>{
 expect(renderToStaticMarkup(createElement(ShowInsights,{samples:[],agent:'a'}))).toBe('');
});
