import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
const source=await readFile(new URL('./telegram-subscribers.ts',import.meta.url),'utf8');
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE settings(id INTEGER PRIMARY KEY,json TEXT NOT NULL); CREATE TABLE events(id TEXT PRIMARY KEY,delivery TEXT);');
 sql.prepare('INSERT INTO settings VALUES(1,?)').run(JSON.stringify({chatId:'123'}));
 const DB={
  prepare(query){let args=[];return {
   bind(...a){args=a;return this},
   async first(){return sql.prepare(query).get(...args)||null},
   async all(){return {results:sql.prepare(query).all(...args)}},
   async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}
  }},
  async batch(statements){sql.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sql.exec('COMMIT');return results}catch(error){sql.exec('ROLLBACK');throw error}}
 };
 const sent=[],attempts=[],failures=new Map();const module={exports:{}};
 const fetch=async(url,options)=>{const body=JSON.parse(options.body);const method=url.split('/').at(-1);
  if(method==='getMe')return Response.json({ok:true,result:{username:'MockMediTrackBot'}});
  if(method==='setWebhook')return Response.json({ok:true,result:true});
  if(method==='sendMessage'){attempts.push(body);const failure=failures.get(body.chat_id);if(failure){failures.delete(body.chat_id);return Response.json({ok:false,error_code:failure,parameters:{retry_after:5}},{status:failure})}sent.push(body);return Response.json({ok:true,result:{message_id:sent.length}})}
  throw Error(method);
 };
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,crypto,TextEncoder,fetch,AbortSignal,Date,Response,setTimeout:fn=>{fn();return 0}});
 const api=module.exports,e={DB,TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_WEBHOOK_SECRET:'test-secret'};
 await api.installTelegram(e);
 const update=(id,chat,text,type='private')=>({update_id:id,message:{chat:{id:chat,type},from:{id:chat},text}});
 const event=id=>sql.prepare('INSERT INTO events VALUES(?,?)').run(id,'pendiente');
 return {api,e,sql,sent,attempts,failures,update,event};
}
test('setup preserves the owner and private start opts in without replacing others',async()=>{
 const f=await fixture();assert.equal(f.sent.length,0);
 await f.api.handleTelegramUpdate(f.e,f.update(1,200,'/start meditrack'));
 await f.api.handleTelegramUpdate(f.e,f.update(2,300,'/start meditrack'));
 await f.api.handleTelegramUpdate(f.e,f.update(1,200,'/start meditrack'));
 await f.api.handleTelegramUpdate(f.e,f.update(3,400,'/start'));
 await f.api.handleTelegramUpdate(f.e,f.update(4,-500,'/start meditrack','group'));
 assert.deepEqual(f.sql.prepare('SELECT chat_id FROM telegram_subscribers WHERE active=1 ORDER BY chat_id').all().map(r=>r.chat_id),['123','200','300']);assert.equal(f.sent.length,3);
});
test('stop cancels only the requesting chat and reinstall never reactivates it',async()=>{
 const f=await fixture();await f.api.handleTelegramUpdate(f.e,f.update(1,200,'/start meditrack'));
 await f.api.handleTelegramUpdate(f.e,f.update(2,123,'/stop'));await f.api.installTelegram(f.e);
 assert.equal(f.sql.prepare('SELECT active FROM telegram_subscribers WHERE chat_id=?').get('123').active,0);
 assert.equal(f.sql.prepare('SELECT active FROM telegram_subscribers WHERE chat_id=?').get('200').active,1);
});
test('one event reaches every subscribed chat once and deduplicates enqueue retries',async()=>{
 const f=await fixture();await f.api.handleTelegramUpdate(f.e,f.update(1,200,'/start meditrack'));f.sent.length=0;f.event('event1');
 await f.api.enqueueTelegram(f.e,'event1','Alerta de prueba local',()=>{throw Error('legacy must not be used')});
 await f.api.enqueueTelegram(f.e,'event1','Alerta de prueba local',()=>{throw Error('legacy must not be used')});
 assert.deepEqual(f.sent.map(x=>x.chat_id).sort(),['123','200']);assert.equal(f.sql.prepare('SELECT delivery FROM events WHERE id=?').get('event1').delivery,'enviado');
});
test('Telegram 429 retries later without resending successful recipients; blocked chats deactivate',async()=>{
 const f=await fixture();await f.api.handleTelegramUpdate(f.e,f.update(1,200,'/start meditrack'));f.sent.length=0;f.event('event2');f.failures.set('200',429);
 await f.api.enqueueTelegram(f.e,'event2','Alert',async()=>{});assert.deepEqual(f.sent.map(x=>x.chat_id),['123']);
 await f.api.drainTelegram(f.e);assert.equal(f.sent.length,1);
 f.sql.exec("UPDATE telegram_deliveries SET next_attempt=0 WHERE status='reintento'");await f.api.drainTelegram(f.e);assert.deepEqual(f.sent.map(x=>x.chat_id).sort(),['123','200']);
 f.event('event3');f.failures.set('200',403);await f.api.enqueueTelegram(f.e,'event3','Alert',async()=>{});assert.equal(f.sql.prepare('SELECT active FROM telegram_subscribers WHERE chat_id=?').get('200').active,0);assert.equal(f.sql.prepare('SELECT delivery FROM events WHERE id=?').get('event3').delivery,'parcial');
});
test('webhook secret must match; interrupted deliveries are not resent blindly',async()=>{
 const f=await fixture();assert.equal(await f.api.secretMatches(null,'secret'),false);assert.equal(await f.api.secretMatches('wrong','secret'),false);assert.equal(await f.api.secretMatches('secret','secret'),true);
 f.sql.prepare("INSERT INTO telegram_deliveries(event_id,chat_id,text,status,next_attempt,last_attempt) VALUES('old','123','old','enviando',0,0)").run();await f.api.drainTelegram(f.e);assert.equal(f.sent.length,0);assert.equal(f.sql.prepare("SELECT status FROM telegram_deliveries WHERE event_id='old'").get().status,'incierto');
});
