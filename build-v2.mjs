import {build} from 'esbuild';
import {readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
await mkdir('dist/server',{recursive:true});await mkdir('dist/dice',{recursive:true});
await build({entryPoints:['src/v2-ui.mjs'],outfile:'dist/dice/v2.js',bundle:true,target:'es2022',minify:true,legalComments:'inline',format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
await copyFile('v2/index.html','dist/dice/index.html');await copyFile('v2/v2.css','dist/dice/v2.css');
await copyFile('dist/dice/v2.js','dist/v2.js.txt');
try{
 await build({entryPoints:['src/v2-worker.mjs'],outfile:'dist/server/index.js',bundle:true,target:'es2022',platform:'browser',format:'esm',minify:true,legalComments:'inline',loader:{'.txt':'text','.html':'text','.css':'text'}});
}finally{await rm('dist/v2.js.txt',{force:true})}
const raw=await readFile('v2/index.html','utf8'),css=await readFile('v2/v2.css','utf8'),js=await readFile('dist/dice/v2.js','utf8');
const standalone=raw.replace('<link rel="stylesheet" href="./v2.css">',()=>'<style>'+css+'</style>').replace('<script defer src="./v2.js"></script>','').replace('</body>',()=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script></body>');
await writeFile('dist/dice/Strategy-Passport-V2.html',standalone);

