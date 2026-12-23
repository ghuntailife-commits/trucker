// Loaded only on interaction. A dictionary match is never approval to change a benefit.
import {arcNotes} from '../../src/ail/arcNotes';
import {allEntries,explainCode,lookupCode,searchDictionary,type DictEntry} from '../../src/ail/dictionary';

import {classifyCoverage} from '../../src/ail/coverage';

// Keep the dictionary's wording intact until the optional shorter explanation is available.
function description(entry?:DictEntry|null){
  if(entry && 'agentDescription' in entry && typeof entry.agentDescription==='string' && entry.agentDescription.trim())return entry.agentDescription;
  return entry?.definition;
}
const labels={verified:'Verified',documented:'Documented',extracted:'Check source page',needs_review:'Unconfirmed'};
export function describe(code:string){
  const {entry:e,family,match}=lookupCode(code);
  const normalized=match==='ocr';
  const arc=arcNotes.get(code.toUpperCase().trim());
  // Classification holds and OCR status come from the dictionary, even for aliases.
  const select=classifyCoverage(code).basis==='held';
  const caution=select?'Select Life · pending review':normalized?'Possible spelling match':e?.conflicts.length?'Conflicting entries':null;
  const status=caution??(e?labels[e.verification]:family?(match==='confirmed_family'?'Confirmed family only':'Related codes only'):'Unknown code');
  const meaning=select?'Select Life. The coverage classification is awaiting review.':
    normalized?'Check the printed code before using the suggested entry.':
    e?.conflicts.length?'The list gives different descriptions for this code. Check the original form.':
    description(e)??family?.note??(e?'No confirmed definition.':'Not in AIL’s list. Check the policy form or ask a supervisor.');
  const cite=explainCode(code)?.cite??'';
  const details=e&&!normalized?[e.forms.length?'Form '+e.forms.join(', '):'',...(e.printedComments??[]).map(c=>'List comment · '+c),...e.notes,...e.conflicts].filter(Boolean).join(' · '):'';
  if(arc){
    const warning=arc.kind==='family'?'Family only · check form':arc.kind==='unresolved'?'Unconfirmed':'';
    const base=e||family||caution?status:'';
    return {entry:e,family,normalized,select,details,
      status:[base,warning].filter(Boolean).join(' · ')||'ARC reference',
      meaning:arc.meaning+(select||!base?'':code.trim().toUpperCase()==='WA70M'?' The scanned series heading conflicts with this reading.':' '+meaning),
      cite:[cite,arc.cite].filter(Boolean).join(' · '),trusted:false};
  }
  return {entry:e,family,status,meaning,cite,normalized,select,details,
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

export function extraCodes(q:string){
  const key=q.trim().toUpperCase();
  if(key.length<2)return [];
  return [...arcNotes].filter(([code,a])=>code.includes(key)||a.meaning.toUpperCase().includes(key)||a.cite.toUpperCase().includes(key)).map(([code])=>code);
}
