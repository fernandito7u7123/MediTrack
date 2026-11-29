import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

async function fixture(overrides={}){
 const source=await readFile(new URL('./monitor.ts',import.meta.url),'utf8');
 const rows=[],events=new Map(),states=new Map([[1,JSON.stringify({min:15,max:25,confirmed:false,telegramEnabled:true,chatId:'test-chat',...overrides})]]),background=[];
 const DB={prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){if(sql.includes('FROM settings'))return states.has(args[0]??1)?{json:states.get(args[0]??1)}:null;return rows.filter(r=>r.source===args[0]).at(-1)||null},async all(){if(!sql.includes("WHERE source='live'"))throw Error("Snapshot sin filtro real");return {results:sql.includes('FROM readings')?rows.filter(r=>r.source==='live').toReversed():[...events.values()].filter(r=>r.source==='live')}} ,async run(){
  let changes=1;
  if(sql.startsWith('INSERT OR IGNORE INTO readings')){if(rows.some(r=>r.id===args[0]))changes=0;else{const [id,time,temperature,humidity,box,movement,source]=args;rows.push({id,time,temperature,humidity,box,movement,source})}}
  else if(sql.startsWith('INSERT OR IGNORE INTO events')){if(events.has(args[0]))changes=0;else events.set(args[0],{kind:args[2],message:args[3],source:args[4],delivery:args[5]})}
  else if(sql.startsWith('UPDATE events'))events.get(args[1]).delivery=args[0];
  else if(sql.startsWith('INSERT INTO settings'))states.set(args[0],args[1]);
  else throw Error(sql);
  return {meta:{changes}};
 }}}};
 let finish;const network=new Promise(resolve=>finish=resolve);
 const module={exports:{}};
 let clock=Date.now();class TestDate extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}};
 const sandbox={module,exports:module.exports,env:{DB,TELEGRAM_BOT_TOKEN:'test'},waitUntil:p=>background.push(p),fetch:()=>network,AbortSignal,Date:TestDate,Response,console};
 const telegramSource=await readFile(new URL('./telegram-subscribers.ts',import.meta.url),'utf8');
 vm.runInNewContext(ts.transpileModule(telegramSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{...sandbox,TextEncoder,crypto,setTimeout});
 const helpers={...module.exports};module.exports={};sandbox.exports=module.exports;Object.assign(sandbox,helpers);
 const code=ts.transpileModule(source.replace(/^import .*;\r?\n/gm,''),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,sandbox);
 return {snapshot:module.exports.snapshot,advance:ms=>clock+=ms,ingest:module.exports.ingest,rows,events,background,finish:()=>finish({ok:true,json:async()=>({ok:true})})};
}
const reading=(id,movement='NORMAL')=>({id,temperature:22,humidity:55,box:'CERRADA',movement});
test('Telegram lento no bloquea confirmacion, estado ni lecturas posteriores',async()=>{
 const f=await fixture();await f.ingest(reading('reading-normal-1'),'live');
 await Promise.race([f.ingest(reading('reading-shock-1','MOVIMIENTO BRUSCO'),'live'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Telegram bloquea la respuesta')),200))]);
 assert.equal(f.background.length,1);assert.equal(f.events.get('reading-shock-1_movement').delivery,'pendiente');
 await f.ingest(reading('reading-normal-2'),'live');assert.equal(f.rows.length,3);
 f.finish();await Promise.all(f.background);assert.equal(f.events.get('reading-shock-1_movement').delivery,'enviado');
});
test('reintento y sacudida sostenida no duplican mensaje; rearme permite otro evento',async()=>{
 const f=await fixture();const r=reading('reading-shock-2','MOVIMIENTO BRUSCO');await f.ingest(r,'live');await f.ingest(r,'live');await f.ingest(reading('reading-shock-3','MOVIMIENTO BRUSCO'),'live');assert.equal(f.background.length,1);
 await f.ingest(reading('reading-normal-3'),'live');await f.ingest(reading('reading-shock-4','MOVIMIENTO BRUSCO'),'live');assert.equal(f.background.length,2);
 f.finish();await Promise.all(f.background);
});
test('demostracion mantiene eventos sin envio externo',async()=>{const f=await fixture();await f.ingest(reading('reading-demo-1','MOVIMIENTO BRUSCO'),'demo');assert.equal(f.background.length,0);assert.equal(f.events.get('reading-demo-1_movement').delivery,'demo')});

test('calibracion y fallo MPU conservan tapa sin alerta ni rearme falso',async()=>{
 const f=await fixture();
 await f.ingest(reading('reading-calib-1','CALIBRANDO'),'live');
 await f.ingest(reading('reading-error-1','ERROR MPU6050'),'live');
 assert.equal(f.rows[0].box,'CERRADA');assert.equal(f.background.length,0);
 await f.ingest(reading('reading-shock-10','MOVIMIENTO BRUSCO'),'live');assert.equal(f.background.length,1);
 await f.ingest(reading('reading-calib-2','CALIBRANDO'),'live');
 await f.ingest(reading('reading-error-2','ERROR MPU6050'),'live');
 await f.ingest(reading('reading-shock-11','MOVIMIENTO BRUSCO'),'live');assert.equal(f.background.length,1);
 await f.ingest(reading('reading-normal-10'),'live');
 await f.ingest(reading('reading-shock-12','MOVIMIENTO BRUSCO'),'live');assert.equal(f.background.length,2);
 f.finish();await Promise.all(f.background);
});

test('avisa apertura y cierre una vez por transición, también con MPU calibrando',async()=>{
 const f=await fixture();await f.ingest(reading('box-first-01'),'live');
 const opened={...reading('box-open-001','CALIBRANDO'),box:'ABIERTA'};
 await f.ingest(opened,'live');await f.ingest(opened,'live');await f.ingest({...opened,id:'box-open-002'},'live');
 await f.ingest(reading('box-close-01','ERROR MPU6050'),'live');
 assert.deepEqual([...f.events.values()].map(e=>e.kind),['box_open','box_closed']);assert.equal(f.background.length,2);
 f.finish();await Promise.all(f.background);
});
test('sin rangos confirmados, no inventa alertas ambientales',async()=>{
 const f=await fixture();await f.ingest({...reading('env-unset-01'),temperature:40,humidity:95},'live');assert.equal(f.events.size,0);
});
test('temperatura y humedad persisten, no repiten y avisan recuperación independientemente',async()=>{
 const f=await fixture({confirmed:true,delay:2,humidityMin:40,humidityMax:60,humidityConfirmed:true,humidityDelay:2});
 const high=id=>({...reading(id),temperature:30,humidity:75});
 await f.ingest(high('env-first-01'),'live');f.advance(1000);await f.ingest(high('env-high-001'),'live');assert.equal(f.events.size,0);
 f.advance(1000);await f.ingest(high('env-high-002'),'live');
 assert.deepEqual([...f.events.values()].map(e=>e.kind),['temperature','humidity']);
 f.advance(1000);await f.ingest(high('env-high-003'),'live');assert.equal(f.events.size,2);
 f.advance(1000);await f.ingest({...high('env-recov-01'),temperature:22},'live');assert.equal(f.events.size,3);
 f.advance(1000);await f.ingest(reading('env-recov-02'),'live');assert.deepEqual([...f.events.values()].map(e=>e.kind),['temperature','humidity','recovery','humidity_recovery']);
 f.finish();await Promise.all(f.background);
});
test('una interrupción de lecturas reinicia la persistencia de humedad',async()=>{
 const f=await fixture({humidityMin:40,humidityMax:60,humidityConfirmed:true,humidityDelay:2});
 await f.ingest({...reading('humidity-gap-01'),humidity:80},'live');f.advance(16000);
 await f.ingest({...reading('humidity-gap-02'),humidity:80},'live');assert.equal(f.events.size,0);
 f.advance(2000);await f.ingest({...reading('humidity-gap-03'),humidity:80},'live');assert.equal([...f.events.values()][0].kind,'humidity');
 f.finish();await Promise.all(f.background);
});

test('snapshot excluye lecturas y eventos históricos de demostración',async()=>{
 const f=await fixture();await f.ingest(reading('demo-hidden-01','MOVIMIENTO BRUSCO'),'demo');await f.ingest(reading('live-visible-01'),'live');const data=await f.snapshot();assert.equal(data.readings.length,1);assert.equal(data.readings[0].source,'live');assert.equal(data.events.length,0);
});
