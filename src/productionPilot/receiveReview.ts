import { z } from 'zod';
import { reviewSchema } from './bridge';
import { decodeIcmInput, rememberReview, type IcmSnapshots } from './icmPreview';

const batch = z.strictObject({
  kind:z.literal('bridgeBatch'), review:reviewSchema, comparisons:z.array(z.unknown()).max(16)
});
// Validate the complete reviewed set before updating either the statements
// or the triage queue. A batch can request identity verification only.
export function decodeReview(raw:string,revision:number){
  if (!raw || raw.length>1500000 || new TextEncoder().encode(raw).length>1500000) return null;
  let value:unknown;
  try {value=JSON.parse(raw)} catch {return null}
  if(!value || typeof value!=='object' || !('kind' in value) || value.kind!=='bridgeBatch')
    return decodeIcmInput(raw,revision);
  const parsed=batch.safeParse(value);
  if(!parsed.success)return null;
  const {review,comparisons}=parsed.data;
  let snapshots:IcmSnapshots={};
  const seen=new Set<string>();
  for(const item of comparisons){
    const x=decodeIcmInput(JSON.stringify(item),revision)?.preview;
    if(!x || x.payee!==review.payee) return null;
    const key=(x.kind==='weeklyPreview'?x.source:'wgb')+'|'+x.period;
    if(seen.has(key))return null;
    seen.add(key);
    snapshots=rememberReview(snapshots,x);
  }
  return {body:{action:'icmIdentity' as const,payee:review.payee},preview:{kind:'bridgeBatch' as const,review,snapshots}};
}
