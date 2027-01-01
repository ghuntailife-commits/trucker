import { createRequire } from 'node:module';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
const local=createRequire(path.resolve('package.json'));
const {build}=local('esbuild');
import os from 'node:os';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'production-qa-'));
const files=(await build({
  plugins:[{name:'offline-fixtures',setup(build){
    const source=JSON.stringify(path.resolve('scripts/production-review/usePracticeDesk.tsx'));
    build.onLoad({filter:/productionPilot\/client\.ts$/},()=>({loader:'ts',contents:'export const PILOT_BUILD=false; export {practiceSend as pilotSend} from '+source+';'}));
    build.onLoad({filter:/app\/ui\/shared\.tsx?$/},()=>({loader:'ts',contents:"export const TZ='America/New_York';"}));
  }}],
  entryPoints:['scripts/production-review/render.tsx'],bundle:true, write:false, outdir:output,
  platform:'browser',format:'iife',jsx:'automatic',minify:true,target:'chrome116',
  nodePaths:[path.resolve('node_modules')], define:{'process.env.NODE_ENV':'"production"'},
  loader:{'.module.css':'local-css'},legalComments:'inline',metafile:true
}));
let js=files.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script').replaceAll('\r\n','\n');
const css=files.outputFiles.find(f=>f.path.endsWith('.css')).text;
const sha=crypto.createHash('sha256').update(js).digest('base64');
const licenses=['react','react-dom','scheduler','zod'].map(pkg=>{
  const f=path.resolve('node_modules',pkg,'LICENSE');return pkg+'\n'+fs.readFileSync(f,'utf8')
}).join('\n\n').replaceAll('--','—');
const result=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${sha}'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>Dispatch · Production · Offline preview</title><style>${css}</style></head>
<body><div id="app"></div><noscript>Open this file in Chrome with JavaScript enabled to use the fictional practice data.</noscript><script>${js}</script></body></html>
<!-- Open source notices
${licenses}
-->`;
const filename=path.join(output,'index.html');
fs.writeFileSync(filename,result);
console.log(filename);
