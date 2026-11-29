import {build} from 'esbuild';
await build({entryPoints:['components/assistant.worker.ts'],outfile:'public/medi-ai-worker.js',bundle:true,format:'esm',platform:'browser',conditions:['browser'],minify:true,target:'es2022',logLevel:'warning'});
