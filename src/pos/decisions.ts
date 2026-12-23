import {unclassifiedPlans,type PosPolicy} from './policy';

export const categories={wl:'Whole life',term:'Term',adb:'ADB rider',adAndD:'AD&D',otherAccident:'Other accidental',exclude:'Exclude from totals'} as const;
export type DecisionKind=keyof typeof categories;
export type Decision={code:string;kind:DecisionKind;meaning:string;source:string};
export type Rules=ReadonlyMap<string,Decision>;
export type Change={code:string;by:string;at:number;previous:Decision|null;next:Decision|null};
export type Book={version:number;entries:Decision[];history:Change[]};
export const emptyBook:Book={version:0,entries:[],history:[]};
export const indexRules=(book:Book):Rules=>new Map(book.entries.map(x=>[x.code,x]));
export const excludeOnly=(code:string)=>/^(TLCH|H30M|H34MFL3|RCNM[12]A3|INC AEJ|RECOUP)$/.test(code);
export function allowed(code:string){
  if(!/^[A-Z0-9][A-Z0-9 @&/+.()-]{0,39}$/.test(code))return false;
  return unclassifiedPlans([{plans:[{plan:code}]} as PosPolicy]).length===1;
}
export function changeBook(book:Book,input:unknown,by:string,at:number):Book{
  if(!input || typeof input!=='object')throw Error('Choose a plan code.');
  const x=input as Record<string,unknown>;
  if(x.version!==book.version)throw Error('Codes changed. Refresh before saving.');
  const code=typeof x.code==='string'?x.code.trim().toUpperCase():'';
  const previous=indexRules(book).get(code)??null;
  let next:Decision|null=null;
  if(x.kind==='reset'){
    if(!previous)throw Error('No saved decision to remove.');
  }else{
    if(!allowed(code))throw Error('Only unresolved plan codes can be classified.');
    if(typeof x.kind!=='string'||!Object.hasOwn(categories,x.kind))throw Error('Choose a valid category.');
    if(typeof x.meaning!=='string'||typeof x.source!=='string'||!x.meaning.trim()||!x.source.trim()||x.meaning.length>180||x.source.length>140)throw Error('Add a short description and source.');
    if(x.kind!=='exclude' && excludeOnly(code))throw Error('This is not primary insured coverage.');
    next={code,kind:x.kind as DecisionKind,meaning:x.meaning.trim(),source:x.source.trim()};
  }
  const entries=book.entries.filter(e=>e.code!==code);
  if(next)entries.push(next);
  return {version:book.version+1,entries,history:[{code,previous,next,at,by},...book.history].slice(0,200)};
}
