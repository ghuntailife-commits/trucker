import {parsePolicies,splitChunks,parsePolicy} from '../../src/pos/policy.ts';

export function checkPage(text) {
  const chunks=splitChunks(text);
  if(chunks.some(c=>!(/\bPolicyNumber\b/i.test(c.text)) && /\bInsured\b/i.test(c.text)))throw Error('Incomplete policy page');
  const blocks=chunks.filter(c=>/\bPolicyNumber\b/i.test(c.text));
  const count=(text.match(/\bPolicyNumber\b/gi)||[]).length;
  if(!count || blocks.length!==count || (text.match(/\bRequirements\s*:/gi)||[]).length<count)
    throw Error('Incomplete policy page');
  if(blocks.some(c=>!/^\s*Requirements\s*:/im.test(c.text)))throw Error('Incomplete policy page');
  const parsed=blocks.map(c=>parsePolicy(c.text,1));
  if(parsed.some(p=>!p?.policyNumber || !p.name || !p.plans.length || !(p.fields.Stage || p.fields.StatusCode)))
    throw Error('Missing policy identifiers, plans or status');
  return parsed;
}

export function reconcile(pages) {
  const seen=new Map();
  let repeats=0;
  for(const page of pages){
    for(const p of checkPage(page)){
      const key=p.policyNumber;
      if(seen.has(key)){
        if(seen.get(key)!==JSON.stringify(p)) throw Error('Conflicting copies of a policy');
        repeats++;
      }
      seen.set(key,JSON.stringify(p));
    }
  }
  const text=pages.join('\n\nINBOX\n\n');
  const result=parsePolicies(text,1);
  if(!seen.size || result.length!==seen.size || result.some(p=>!seen.has(p.policyNumber)))
    throw Error('Policy totals do not reconcile');
  // Rejoining pages must not change their fields or their primary/associated relationships.
  const expected=new Map();
  for(const page of pages)for(const p of parsePolicies(page,1)){
    if(!expected.has(p.policyNumber))expected.set(p.policyNumber,JSON.stringify(p));
  }
  if(result.some(p=>expected.get(p.policyNumber)!==JSON.stringify(p)))throw Error('Household boundaries changed');
  return {text,count:result.length,repeats};
}
