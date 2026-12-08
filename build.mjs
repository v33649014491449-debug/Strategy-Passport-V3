import {build} from 'esbuild';
import {readFileSync, writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const buildResult=await build({entryPoints:['src/app.mjs'],outfile:'dist/arena.js',bundle:true,format:'iife',target:['es2022'],minify:true,metafile:true,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'}});
const notices=new Set();
for(const path of Object.keys(buildResult.metafile.inputs)){
 if(!path.includes('node_modules/'))continue;
 const root=path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1];
 if(!root)continue;
 for(const file of ['LICENSE','LICENSE.md','LICENSE.txt','LICENSE-MIT','NOTICE','NOTICE.txt']){
  const p=join(root,file);if(existsSync(p))notices.add(root+' / '+file+'\n'+readFileSync(p,'utf8'));
 }
}
writeFileSync('dist/third-party.txt','TradingView Lightweight Charts™\nCopyright (c) 2025 TradingView, Inc. https://www.tradingview.com/\n\n'+[...notices].join('\n\n'));

