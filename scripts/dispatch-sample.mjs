// Static review only. Production must use the regular Next build.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
if(process.env.VERCEL_ENV==='production') throw new Error('Sample preview cannot go to production');
const out=await build({
 entryPoints:['demo/entry.tsx'],bundle:true,minify:true,format:'iife',jsx:'automatic',
 target:'es2020',outdir:'review-out',write:false,
 define:{'process.env.NODE_ENV':'"production"', 'process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'""','process.env':'{}'},
 plugins:[{name:'sample-only',setup(b){b.onLoad({filter:/realSeed\.ts$/},()=>({contents:'export const REAL_SEED=null;',loader:'js'}))}}]
});
const css=readFileSync('app/globals.css','utf8')+'\n'+out.outputFiles.find(f=>f.path.endsWith('.css')).text;
const js=out.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
mkdirSync('review-out',{recursive:true});
writeFileSync('review-out/index.html',`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; worker-src 'none'; media-src 'none'">
<title>Dispatch · Sample contacts</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap">
<style>${css}
.demo-tip {position:fixed;z-index:9999;bottom:6px;right:10px;color:var(--text);background:var(--panel);font:600 11px system-ui;border:1px solid var(--line);border-radius:12px;padding:4px 10px;pointer-events:none}
</style></head><body><div id="root"></div><div class="demo-tip">Sample data · Local only</div>
<script>
localStorage.setItem('trucker-results-tab','shows');window.open=()=>null;
document.addEventListener('click',e=>{if(e.target.closest?.('a[href]') && !e.target.closest('a[download]'))e.preventDefault()},true);
HTMLAnchorElement.prototype.click=function(){if(this.download && this.href.startsWith('blob:')) this.dispatchEvent(new MouseEvent('click'))};
</script>
<script>${js}</script></body></html>`);

import {spawnSync} from 'node:child_process';
const run=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','--reporter=json','--outputFile=/tmp/dispatch-tests.json'],{env:{PATH:process.env.PATH,HOME:'/tmp',CI:'1',NODE_ENV:'test'},timeout:160000});
let result='Test runner unavailable';
if(run.status===0){
 const t=JSON.parse(readFileSync('/tmp/dispatch-tests.json','utf8'));
 result=t.numPassedTests+' passed · '+t.numFailedTests+' failed · '+t.numPendingTests+' skipped';
}else{result='Test run failed';console.error(run.stderr?.toString().slice(-1500))}
writeFileSync('review-out/sizes.html',`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dispatch · Screen sizes</title>
<style>*{box-sizing:border-box}body{margin:0;background:#132139;color:white;font:13px system-ui;display:flex;flex-direction:column;height:100dvh}header{display:flex;gap:8px;padding:10px;align-items:center;justify-content:center;flex-wrap:wrap}button{font:inherit;cursor:pointer;padding:7px 12px;border-radius:8px;border:1px solid #587491;background:#203653;color:white}button[aria-pressed=true]{background:white;color:#182940}iframe{border:0;flex:1;display:block;margin:auto;width:100%;max-width:100%;background:white;min-height:0}small{color:#c4d6eb}</style>
<header><b>Dispatch · Sample · ${process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,7) || "local"}</b><button aria-pressed="true" data-w="100%">Desktop</button><button data-w="768px">Tablet</button><button data-w="390px">Phone</button><button data-w="320px">Small phone</button><button id="theme" title="Reload in the other theme">Switch theme</button><small>${result}</small></header><iframe title="Dispatch" src="/"></iframe>
<script>const frame=document.querySelector('iframe');document.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{frame.style.width=b.dataset.w;document.querySelectorAll('[data-w]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
document.querySelector('#theme').onclick=()=>{localStorage.setItem('trucker-theme',frame.contentDocument.documentElement.dataset.theme==='dark'?'light':'dark');frame.contentWindow.location.reload()}</script>`);
