import {describe,it,expect} from 'vitest';
import {contact,et} from './helpers';
import {dialerAction} from '../src/rules/engine';
import {TAGS} from '../src/rules/tags';
import {restWhy,inAgentContacts,SETTLE_MS} from '../src/library/resting';
import {mergeReturns,planHandout,restriction} from '../src/library/library';
import {dialable} from '../src/contacts/dialList';
const now = et(10,14);
describe('Contacts ownership',()=>{
  it.each(['notint','hungup','dnc'] as const)('routes %s after undo time',key=>{
    const c=dialerAction(contact(),key,now).contact;
    expect(inAgentContacts(c,now)).toBe(false);
    expect(dialable(c,now)).toBe(false);
    expect(restWhy(c,now+SETTLE_MS)).toBe(({dnc:'suppressed',hungup:'hangup',notint:'declined'})[key]);
    const lib=mergeReturns({v:1,contacts:[],handouts:[]},[{contact:c,byName:'Agent',at:now,reason:key}],()=> 'one').state.contacts;
    expect(lib[0].history?.returnedBy).toBe('Agent');
    expect(lib[0].notes).toBe(c.notes);
    expect(restriction(lib[0])).toBe(key==='hungup'?null:key==='dnc'?'Do not call':'Not interested');
    if(key!=='hungup')expect(planHandout(['one'],lib,{id:'other',name:'Other',states:['TX']},[],{now,nextId:()=> 'new',resting:true})[0].ok).toBe(false);
  });
  it('returns a number rest after the undo window without treating callbacks as aged',()=>{
    const c = contact({dials:8,newNumberMark:8.5,lastDialed:now,callAt:now+7*86400000});
    expect(inAgentContacts(c,now)).toBe(false);
    expect(restWhy(c,now)).toBeNull();
    expect(restWhy(c,now+SETTLE_MS)).toBe('dialRest');
    expect(restWhy({...c,tag:TAGS.callback},now+SETTLE_MS)).toBeNull();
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
