import {parsePolicies,splitChunks,parsePolicy,isPending} from '../../src/pos/policy.ts';

const marker=/^\s*Policy Pending data\s*:?\s*$/im;
function sameDob(a,b){
  if(!a||!b||a===b)return true;
  const date=value=>value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?:\s+12:00:00 AM)?$/i);
  const x=date(a),y=date(b);
  if(!x||!y||+x[1]!==+y[1]||+x[2]!==+y[2])return false;
  return x[3].length===y[3].length?x[3]===y[3]:x[3].slice(-2)===y[3].slice(-2);
}

// Only allow a change of page context when both primary records point back
// to one another and both pages contain exactly the same set of policies.
function compatible(a,b){
  if(JSON.stringify(a.policy)===JSON.stringify(b.policy))return true;
  if(!a.root||!b.root||a.root===b.root||a.members!==b.members)return false;
  if(a.policy.assocOf&&b.policy.assocOf){
    const withoutRoot=p=>JSON.stringify({...p,assocOf:undefined});
    return withoutRoot(a.policy)===withoutRoot(b.policy);
  }
  const primary=a.policy.assocOf?b.policy:a.policy;
  const linked=a.policy.assocOf?a.policy:b.policy;
  if(primary.assocOf||!linked.assocOf)return false;
  const own=({assocOf,owners,age,gender,...fields})=>JSON.stringify(fields);
  return own(primary)===own(linked) &&
    (!linked.age||!primary.age||primary.age===linked.age) &&
    (!linked.gender||!primary.gender||primary.gender===linked.gender);
}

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
       prior.name.toUpperCase()===p.name.toUpperCase() && sameDob(prior.dob,p.dob)){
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
    // The entry could not be read. Keep its position so the held list stays right.
    if(page.error){held.set(i,page.error);return null}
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
      const roots=parsed.filter(p=>!p.assocOf);
      const root=roots.length===1?roots[0].policyNumber:null;
      const members=JSON.stringify(parsed.map(p=>p.policyNumber).sort());
      for(const p of record.policies){
        const key=p.policyNumber,assocOf=parsed.find(x=>x.policyNumber===key)?.assocOf;
        const signature={root,members,policy:{...p,assocOf}};
        if(versions.get(key)?.some(v=>!compatible(v,signature)))held.set(i,'Conflicting copies of a policy');
        if(!versions.has(key))versions.set(key,[]);
        versions.get(key).push(signature);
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
    if(!expected.has(p.policyNumber))expected.set(p.policyNumber,JSON.stringify(p));
  const result=parsePolicies(text,1);
  if(result.length!==expected.size||result.some(p=>expected.get(p.policyNumber)!==JSON.stringify(p)))
    throw Error('Household boundaries changed');
  return {text,count:result.length,repeats:accepted.reduce((n,r)=>n+r.policies.length,0)-result.length,
    pending:accepted.reduce((n,r)=>n+r.pending,0),rows:accepted.reduce((n,r)=>n+r.rows,0),
    held:[...held].sort(([a],[b])=>a-b).map(([i,reason])=>({position:i+1,reason}))};
}
