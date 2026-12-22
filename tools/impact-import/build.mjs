import {build} from 'esbuild';
import {copyFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
await mkdir('dist',{recursive:true});
for(const file of ['manifest.json','launch.js','review.html'])await copyFile(file,'dist/'+file);
await build({entryPoints:['review.mjs'],bundle:true,outfile:'dist/review.js',format:'esm',target:'chrome115'});
