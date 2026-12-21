import {describe,it,expect} from 'vitest';
import {contact,et} from './helpers';
import {dialerAction} from '../src/rules/engine';
import {TAGS} from '../src/rules/tags';
import {restWhy,inAgentContacts,SETTLE_MS} from '../src/library/resting';
import {mergeReturns,planHandout,restriction} from '../src/library/library';
import {groupMatches,dialable} from '../src/contacts/dialList';
const now = et(10,14);
describe('Contacts ownership',()=>{
  const day=86400000;
  it('keeps a hang-up assigned and dialable even after the idle threshold',()=>{
    const c=dialerAction(contact({dials:12}),'hungup',now).contact;
    expect(c.returnOutcome).toBe('hungup');
    expect(inAgentContacts(c,now)).toBe(true);
    expect(dialable(c,now)).toBe(true);
    expect(restWhy(c,now+90*day)).toBeNull();
    const retry=dialerAction(c,'noanswer',now+day).contact;
    expect(retry.returnOutcome).toBe('hungup');
    expect(restWhy(retry,now+90*day)).toBeNull();
    const ctx={now:now+day,lost:new Set<string>()};
    expect(groupMatches({pick:'worked',states:[]},retry,ctx)).toBe(true);
    expect(groupMatches({pick:'notint',states:[]},retry,ctx)).toBe(false);
    expect(dialerAction(retry,'callback',now+day,undefined,{when:'tomorrow 2pm'}).refused).toBeFalsy();
  });
  it.each(['notint','hungup','dnc'] as const)('keeps Hardcards for %s',key=>{
    const c=dialerAction(contact({list:'Hardcards'}),key,now,undefined,{note:'Spanish only'}).contact;
    expect(c.list).toBe('Hardcards');
    expect(inAgentContacts(c,now)).toBe(true);
    expect(restWhy({...c,holdKind:'rest',holdUntil:now+day},now+SETTLE_MS)).toBeNull();
    expect(restWhy(c,now+90*day)).toBeNull();
    if(key==='dnc')expect(dialable(c,now)).toBe(false);
  });
  it.each(['notint','dnc'] as const)('returns %s with history, only DNC remains blocked',key=>{
    const c=dialerAction(contact({dials:4}),key,now).contact;
    const at=now+SETTLE_MS;
    expect(inAgentContacts(c,now)).toBe(false);
    expect(dialable(c,now)).toBe(false);
    expect(restWhy(c,at)).toBe(key==='dnc'?'suppressed':'declined');
    const lib=mergeReturns({v:1,contacts:[],handouts:[]},[{contact:c,byName:'Agent',at,reason:key}],()=> 'one').state.contacts;
    expect(lib[0].history).toMatchObject({returnedBy:'Agent',dials:c.dials});
    expect(lib[0].notes).toBe(c.notes);
    expect(restriction(lib[0])).toBe(key==='dnc'?'Do not call':null);
    if(key==='notint')expect(lib[0].history?.tag).toBe('Not interested');
    const canSend=(t:number)=>planHandout(['one'],lib,{id:'other',name:'Other',states:['TX']},[],{now:t,nextId:()=> 'new',resting:true})[0].ok;
    expect(canSend(at+75*day-1)).toBe(false);
    expect(canSend(at+75*day)).toBe(key==='notint');
  });
  it('rests the number on dial eight, swaps to backup and stays assigned',()=>{
    const backup='2145550199';
    const c=dialerAction(contact({dials:7,backup}),'noanswer',now).contact;
    expect(c.dials).toBe(8);
    expect(c.phone.replace(/\D/g,'')).toBe(backup);
    expect(c.callAt).toBeGreaterThan(now);
    expect(inAgentContacts(c,now+SETTLE_MS)).toBe(true);
    expect(restWhy(c,now+SETTLE_MS)).toBeNull();
  });
  it('distinguishes pausing from returning and excludes transfers',()=>{
    expect(inAgentContacts(contact({holdKind:'pause',holdUntil:now+100}),now)).toBe(true);
    expect(inAgentContacts(contact({holdKind:'rest',holdUntil:now+100}),now)).toBe(false);
    expect(inAgentContacts(contact({tag:TAGS.given}),now)).toBe(false);
    expect(inAgentContacts(contact({tag:TAGS.dnc}),now)).toBe(false);
    expect(inAgentContacts(contact({dials:15,lastDialed:now-86400000}),now)).toBe(false);
    expect(restWhy(contact({tag:TAGS.notInterested}),now)).toBeNull();
  });
});
