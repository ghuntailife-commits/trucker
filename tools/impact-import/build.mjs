import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {copyFile,mkdir,readFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
process.chdir(here);
await mkdir('dist',{recursive:true});
for(const file of ['manifest.json','launch.js','review.html'])await copyFile(file,'dist/'+file);
await build({absWorkingDir:here,entryPoints:['review.mjs'],bundle:true,outfile:'dist/review.js',format:'esm',target:'chrome115'});
// What agents install: manifest.json at the top of the ZIP, no folder around it.
const {version}=JSON.parse(await readFile('manifest.json','utf8')),zip='Dispatch-Impact-Assistant-'+version+'.zip';
await rm(zip,{force:true});
execFileSync('zip',['-q','-X','../'+zip,'manifest.json','launch.js','review.html','review.js'],{cwd:here+'dist'});
console.log('Built '+zip);
