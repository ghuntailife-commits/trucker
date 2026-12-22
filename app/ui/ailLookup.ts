// Loaded only on interaction. A dictionary match is never approval to change a benefit.
import {allEntries,explainCode,lookupCode,searchDictionary,type DictEntry} from '../../src/ail/dictionary';

export const displayText=(text:string)=>text.replace(/George \(owner\)|George/g,'Dispatch')
  .replace('Term life insurance: 10-year renewable and convertible term. Counts as term and as life coverage; not whole life, not accidental.', '10-year renewable and convertible term life insurance.')
  .replace('Not on the plan list exactly. The list has TRC10FN, "10 Yr Ren/Conv" Female non-smoker (plan code 5 230 45, form 61000), which agrees.', 'Dispatch confirmed this exact code. The printed AIL list shows a related entry, TRC10FN, on form 61000.')
  .replace('Policy form 21000: the form Dispatch confirmed for LWLR/RWLR whole life (form alone does not prove the product).','Form 21000 is also used for LWLR and RWLR. Verify the plan code separately.');
const labels={verified:'Verified',documented:'Documented',extracted:'Check source page',needs_review:'Unconfirmed'};
const literal=(s:string)=>s.trim().toUpperCase();
export function describe(code:string){
  const {entry:e,family,match}=lookupCode(code);
  const normalized=!!e && literal(e.code)!==literal(code);
  const select=!!e && /^R?WLS/.test(e.code) && e.sources.some(s=>/21000|select life/i.test(s.text??''));
  const caution=select?'Select Life · pending review':normalized?'Possible spelling match':e?.conflicts.length?'Conflicting entries':null;
  const status=caution??(e?labels[e.verification]:family?(match==='confirmed_family'?'Confirmed family only':'Related codes only'):'Unknown code');
  const meaning=select?'Select Life. The coverage classification is awaiting review.':
    normalized?'Check the printed code before using the suggested entry.':
    e?.conflicts.length?'The list gives different descriptions for this code. Check the original form.':
    e?.definition??family?.note??(e?'No confirmed definition.':'Not in AIL’s list. Check the policy form or ask a supervisor.');
  const cite=displayText(explainCode(code)?.cite??'').replace('Dispatch, Dispatch','Dispatch');
  const summary=e?.kind==='plan'&&e.name&&!caution
    ? meaning.replace(/ Series heading: "[^"]+"\./,'').replace(/ This code: "([^"]+)"\./,' · $1').replace('. ·',' ·')
    : meaning;
  return {entry:e,family,status,meaning:displayText(summary),cite,normalized,select,
    trusted:!caution&&!!e&&['verified','documented'].includes(e.verification)};
}
export function findEntries(q:string){
  const query=q.trim();
  if(!query)return [];
  const exact=lookupCode(query).entry;
  const found=new Map<string,DictEntry>();
  if(exact)found.set(exact.key,exact);
  if(/^[\d -]+$/.test(query)){
    const digits=query.replace(/\D/g,'');
    if(digits.length>=3)for(const e of allEntries()){
      if([...e.forms,...e.planCodes].some(id=>id.replace(/\D/g,'')===digits))found.set(e.key,e);
    }
  }
  for(const e of searchDictionary(query,40))found.set(e.key,e);
  return [...found.values()];
}
