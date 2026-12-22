import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const compiled=await build({entryPoints:['batch.mjs'],bundle:true,format:'esm',write:false,platform:'node'});
const {checkPage,reconcile}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const fixture=(id,plan='WLEX4FN')=>`Policy Details
LANE, AVERY 40 Female
Owner(s):
LANE, AVERY
Insured
LANE AVERY
20 TEST ST MIAMI FL 33127
Mobile: 3055550132
MonthlyBilling 10.00
PolicyNumber ${id}
Stage Active
Plan Coverage AnnPrem Cease Age
${plan} 10000.00 120.00 01/50 40
Comments: Sample
Requirements:`;
const a=fixture('1234567'), b=fixture('1234568');
test('one primary and one associated policy',()=>{
 const pair=a+'\nAssociated Household Policies\n'+b.slice(b.indexOf('Insured'));
 assert.equal(reconcile([pair]).count,2);
});
test('separate primary pages retain their own policy numbers',()=>assert.equal(reconcile([a,b]).count,2));
test('count identical repeats once',()=>assert.equal(reconcile([a,a]).repeats,1));
test('hold conflicting repeats even when Dispatch would keep the first',()=>assert.throws(()=>reconcile([a,fixture('1234567','TERM')]),/Conflicting/));
test('reject incomplete, empty or unparsed records',()=>{
 for(const t of ['',a.replace('Requirements:',''),a.replace('1234567',''),a.replace('WLEX4FN','?'),a.replace('Stage Active','')])assert.throws(()=>checkPage(t));
});
