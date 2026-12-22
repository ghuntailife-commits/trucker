import {build} from 'esbuild';
import {copyFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
process.chdir(here);
await mkdir('dist',{recursive:true});
for(const file of ['manifest.json','launch.js','review.html'])await copyFile(file,'dist/'+file);
await build({absWorkingDir:here,entryPoints:['review.mjs'],bundle:true,outfile:'dist/review.js',format:'esm',target:'chrome115'});
