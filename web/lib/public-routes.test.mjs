import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
function compile(source,context){const module={exports:{}};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{...context,module,exports:module.exports});return module.exports}
const access=compile(await readFile(new URL('./access.ts',import.meta.url),'utf8'),{});
const source=(await readFile(new URL('../app/api/[...path]/route.ts',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'');
let changes=0;
const env={DEVICE_API_KEY:'device-test',ADMIN_EMAILS:'owner@example.test'};
const telegram=compile(await readFile(new URL('./telegram-subscribers.ts',import.meta.url),'utf8'),{TextEncoder,crypto});
const routes=compile(source,{...telegram,...access,Response,URL,crypto,runtime:()=>env,snapshot:async()=>({settings:{chatId:'private',min:15},readings:[{box:'ABIERTA'}],events:[]}),ingest:async()=>{changes++;return {ok:true}}});
test('anonymous HTTP snapshot returns sensor data without private Telegram identifier',async()=>{
 const res=await routes.GET(new Request('https://example.test/api/snapshot'));
 assert.equal(res.status,200);const data=await res.json();assert.equal(data.readings[0].box,'ABIERTA');assert.equal('chatId' in data.settings,false);assert.equal(data.access.canManage,false);
});
test('anonymous writes denied; device keeps its own bearer authentication',async()=>{
 for(const path of ['settings','demo','telegram/test','telegram/link','device']){
  const res=await routes.POST(new Request('https://example.test/api/'+path,{method:'POST',body:'{}'}));assert.equal(res.status,path==='device'?401:403);
 }
 assert.equal(changes,0);
 const ok=await routes.POST(new Request('https://example.test/api/device',{method:'POST',headers:{Authorization:'Bearer device-test'},body:'{}'}));assert.equal(ok.status,200);assert.equal(changes,1);
});

test('Telegram webhook and setup reject requests without their own secrets',async()=>{for(const path of ['webhook','setup','health']){const r=await routes.POST(new Request('https://example.test/api/telegram/'+path,{method:'POST',body:'{}'}));assert.equal(r.status,401)}});

test('el administrador tampoco puede generar lecturas simuladas',async()=>{
 const before=changes;const r=await routes.POST(new Request('https://example.test/api/demo',{method:'POST',headers:{Origin:'https://example.test','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'},body:'{}'}));assert.equal(r.status,410);assert.equal(changes,before);
});
