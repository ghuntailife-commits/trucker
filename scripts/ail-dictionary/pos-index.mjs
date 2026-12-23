// Run from the repository root with #41 present, or pass its checkout as argv[2].
// node scripts/ail-dictionary/pos-index.mjs ../dictionary [--check]
// Keep the dictionary and its approval gate authoritative without bundling the PDF rows on Today.
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
const root=process.argv.slice(2).find(a=>!a.startsWith('--'))??'.';
const result=await build({absWorkingDir:resolve(root),stdin:{resolveDir:resolve(root),contents:
  "export {allEntries,isAccidentHospital} from './src/ail/dictionary'; export {classifyCoverage,calculationKind,approvedWholeCodes} from './src/ail/coverage'"},
  platform:'node',format:'esm',bundle:true,write:false});
const {allEntries,isAccidentHospital,classifyCoverage,calculationKind,approvedWholeCodes}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
const rows={term:[],senior:[],whole:[],hold:[],approved:[],hospital:[]};
for(const entry of allEntries()){
  if(entry.kind!=='plan')continue;
  const code=entry.code.toUpperCase().trim();
  const c=classifyCoverage(code);
  // A71000 accident hospital: the line's amount is a daily hospital benefit, never life or AD&D (agency owner, 2026-12-22)
  if(isAccidentHospital(entry)&&!entry.conflicts.length){rows.hospital.push(code);continue;}
  // Hold all ambiguous WLS variants, including WLSMS which has a WL comment on a Select Life form.
  if(/^[LNRX]?WLS/.test(code) && (c.kind!=='wl'||entry.sources.some(s=>/Select Life|\b21000\b/i.test(s.text)))){
    rows.hold.push(code);continue;
  }
  if(c.basis==='george' && c.reviewed && !entry.conflicts.length){
    if(c.kind==='wl')rows.whole.push(code);
    else if(c.kind==='term')rows.term.push(code);
    else continue;
    rows.approved.push(code);continue;
  }
  if(c.basis!=='source_exact'||entry.conflicts.length)continue;
  if(c.kind==='term')rows.term.push(code);
  else if(c.kind==='wl'&&/^SRG?WL/.test(code))rows.senior.push(code);
  else continue;
  if(calculationKind(code)===c.kind)rows.approved.push(code);
}
// Exact owner decisions also cover variants missing from the printed list.
const listed = new Set(allEntries().map(e=>e.code.toUpperCase().trim()));
for(const code of approvedWholeCodes){
  if(listed.has(code))continue;
  if(calculationKind(code)!=='wl'||/^[LNRX]?WLS/.test(code))throw Error('Check approval '+code);
  rows.whole.push(code);
  rows.approved.push(code);
}
if(!rows.term.length||!rows.senior.length||!rows.hold.includes('WLSMS')||!rows.hospital.includes('A71MRIFL'))throw Error('Unexpected AIL source');
for(const list of Object.values(rows))list.sort();
const file='src/pos/ailIndex.json',json=JSON.stringify(rows,null,2)+'\n';
if(process.argv.includes('--check')){
  if(readFileSync(file,'utf8')!==json)throw Error('Rebuild and review the POS dictionary index');
}else writeFileSync(file,json);
console.log(Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length])));
