import {parsePolicies,splitChunks,parsePolicy,isPending} from '../../src/pos/policy.ts';

const marker=/^\s*Policy Pending data\s*:?\s*$/im;
function inspect(page){
  const text=typeof page==='string'?page:page.text;
  const chunks=splitChunks(text);
  const blocks=chunks.filter(c=>/\bPolicyNumber\b/i.test(c.text));
  const count=(text.match(/\bPolicyNumber\b/gi)||[]).length;
  if(!count || blocks.length!==count || blocks.length!==chunks.length)throw Error('Incomplete policy page');
  if(typeof page!=='string' && page.rows?.length!==count)throw Error('Plan table count mismatch');
  const marked=new Set([...text.matchAll(/^\s*Policy Pending data\s*:?\s*$/gim)]
    .map(m=>(text.slice(0,m.index).match(/\bPolicyNumber\b/gi)||[]).length));
  const seen=new Map(),kept=[],policies=[];
  let pending=0,rows=0;
  for(const [i,block] of blocks.entries()){
    const raw=block.text.replace(marker,'');
    const p=parsePolicy(raw,1);
    if(!p?.policyNumber || !p.name || !(p.fields.Stage || p.fields.StatusCode))
      throw Error('Missing policy identifiers or status');
    if(typeof page!=='string' && p.plans.length!==page.rows[i])throw Error('Plan row mismatch');
    if(!p.plans.length)throw Error('Missing plan rows');
    rows+=p.plans.length;
    const prior=seen.get(p.policyNumber);
    // Only a marked, later pending snapshot of the same insured on this page.
    if(prior && marked.has(i) && !isPending(prior) && isPending(p) &&
       prior.name.toUpperCase()===p.name.toUpperCase() && (!prior.dob||!p.dob||prior.dob===p.dob)){
      pending++;
      continue;
    }
    if(!/^\s*Requirements\s*:/im.test(raw))throw Error('Incomplete policy page');
    seen.set(p.policyNumber,p);
    policies.push(p);
    kept.push((block.assoc?'Associated Household Policies\n':'')+raw.trim());
  }
  return {text:pending?kept.join('\n'):text,policies,pending,rows};
}

export function checkPage(page){return inspect(page).policies}

export function reconcile(pages) {
  const held=new Map(),byNumber=new Map(),versions=new Map();
  const records=pages.map((page,i)=>{
    const raw=typeof page==='string'?page:page.text;
    const chunks=splitChunks(raw);
    for(const chunk of chunks){
      const id=parsePolicy(chunk.text,1)?.policyNumber;
      if(!id)continue;
      if(!byNumber.has(id))byNumber.set(id,new Set());
      byNumber.get(id).add(i);
    }
    try{
      const record=inspect(page);
      const parsed=parsePolicies(record.text,1);
      for(const p of record.policies){
        const key=p.policyNumber,assocOf=parsed.find(x=>x.policyNumber===key)?.assocOf;
        const signature=JSON.stringify({...p,assocOf});
        if(versions.has(key)&&versions.get(key)!==signature)held.set(i,'Conflicting copies of a policy');
        versions.set(key,signature);
      }
      return record;
    }catch(error){
      held.set(i,error.message);
      return null;
    }
  });
  // Never transfer the other half of a held household via another inbox entry.
  let changed=true;
  while(changed){
    changed=false;
    for(const group of byNumber.values()){
      if(![...group].some(i=>held.has(i)))continue;
      for(const i of group)if(!held.has(i)){held.set(i,'Linked to another held entry');changed=true}
    }
  }
  const accepted=records.filter((r,i)=>r&&!held.has(i));
  const text=accepted.map(r=>r.text).join('\n\nINBOX\n\n');
  const expected=new Map();
  for(const record of accepted)for(const p of parsePolicies(record.text,1))
    expected.set(p.policyNumber,JSON.stringify(p));
  const result=parsePolicies(text,1);
  if(result.length!==expected.size||result.some(p=>expected.get(p.policyNumber)!==JSON.stringify(p)))
    throw Error('Household boundaries changed');
  return {text,count:result.length,repeats:accepted.reduce((n,r)=>n+r.policies.length,0)-result.length,
    pending:accepted.reduce((n,r)=>n+r.pending,0),rows:accepted.reduce((n,r)=>n+r.rows,0),
    held:[...held].sort(([a],[b])=>a-b).map(([i,reason])=>({position:i+1,reason}))};
}
