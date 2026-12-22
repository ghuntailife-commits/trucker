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
window.open=()=>null;
document.addEventListener('click',e=>{if(e.target.closest?.('a[href]') && !e.target.closest('a[download]'))e.preventDefault()},true);
HTMLAnchorElement.prototype.click=function(){if(this.download && this.href.startsWith('blob:')) this.dispatchEvent(new MouseEvent('click'))};
</script>
<script>${js}</script></body></html>`);
