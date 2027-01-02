import {it,expect,describe} from 'vitest';
import {impactChecks} from '../src/productionPilot/actions';
import {reviewSchema,releaseSchema} from '../src/productionPilot/bridge';
import {decodeReview} from '../src/productionPilot/receiveReview';

const month={month:'2026-12',prior:'2026-11',status:'matched',payment:'matched',payDate:'2026-12-15',
  cycle:'2026-12-16',net:77500,ach:true,cleared:true,cash:77500,prepaid:140000,firstPrepaid:-43000,initial:-14000,
  ending:-77500,transfer:0,renewal:0,aal:8000,accounts:2,ledger:{opening:-4000,backend:90000,backendDebit:0,
    appointment:3500,vote:1000,fees:0,act:4000,att:0,other:0}};
const policy={source:'MODs',tail:'0319',status:'Filter · Assigned · Bad ACH',match:'review',reason:'Verify the writer.',
  icmStatus:'Possible match · Returned draft',followUp:'Verify the original MOD.'};
const review={kind:'bridgePreview',payee:'99999',months:[month],reports:[],
  sources:[{source:'MODs',partial:true,count:2,skipped:1}],cases:[policy]};
const wk={kind:'weeklyPreview',source:'submit',payee:'99999',period:'2026, Week 49, Dec 3',rows:[]};
const batch={kind:'bridgeBatch',review,comparisons:[wk]};
const decode=(raw:unknown)=>decodeReview(JSON.stringify(raw),42);
describe('Private Production intake',()=>{
  it('only requests a server identity check for a combined comparison',()=>{
    const r=decode(batch);
    expect(r?.body).toEqual({action:'icmIdentity',payee:'99999'});
    expect(r?.preview).toMatchObject({kind:'bridgeBatch',review,snapshots:{submit:wk}});
  });
  it('rejects a mixed or malformed batch as a whole without initiating a save',()=>{
    for(const comparisons of [[wk,wk],[{...wk,payee:'99998'}],['99999'],[{action:'icmMTD'}],[{...wk,rows:[{own:false}]}]])
      expect(decode({...batch,comparisons})).toBeNull();
    for(const extra of [{months:[month,month]},{agentName:'Example'},{cases:[{...policy,bank:'no'}]},
      {cases:[{...policy,tail:'12345'}]},{cases:[{...policy,source:'Applications'}]}])
      expect(decode({...batch,review:{...review,...extra}})).toBeNull();
    expect(decode({...batch,action:'saveRelease'})).toBeNull();
  });
  it('does not equate prepaid changes with Backend or a cleared payment',()=>{
    expect(releaseSchema.safeParse(month).success).toBe(true);
    for(const change of [{prior:'2026-10'},{payDate:null},{cycle:'2027-01-02'},{ledger:null},
      {cash:77501},{ledger:{...month.ledger,backend:43000}},{cash:0},{status:'missing'}])
      expect(releaseSchema.safeParse({...month,...change}).success).toBe(false);
    const credit={...month,cash:0,payDate:null,net:null,cycle:null,ach:null,cleared:null,payment:'absent'};
    expect(releaseSchema.safeParse(credit).success).toBe(true);
    expect(releaseSchema.safeParse({...credit,cleared:true}).success).toBe(false);
  });
  it('keeps equal suffixes separate and avoids closing, linking or counting a loss based on an Impact list',()=>{
    const checks=impactChecks(reviewSchema.parse({...review,cases:[policy,{...policy,status:'Open'}]}));
    expect(checks).toHaveLength(2);
    expect(checks[0].key).not.toBe(checks[1].key);
    for(const x of checks){ expect(x.person).toBeUndefined();expect(x.group).toBe('impact'); }
    expect(impactChecks(reviewSchema.parse({...review,cases:[{...policy,status:'Resolved'}]}))).toHaveLength(0);
    const held=impactChecks(reviewSchema.parse({...review,cases:[],months:[{...month,status:'conflict',ledger:null}]}));
    expect(held[0].title).toMatch(/disagree/);
  });
});

it('treats a masked exact claim as an assistant suggestion without assigning a sale',()=>{
  const claims=impactChecks(reviewSchema.parse({...review,cases:[{...policy,match:'exact',reason:'Exact match confirms identity.'}]}));
  expect(claims[0].person).toBeUndefined();
  expect(claims[0].evidence).toContain('Assistant match · verify full policy');
  expect(claims[0].evidence.join(' ')).not.toContain('confirms identity');
});
