import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serve} from './worker.mjs';
const env={SITE_ACCESS:'only-for-test'};
test('public snapshot removes private chat and cannot grant management',async()=>{
 const r=await serve(new Request('https://public.test/api/snapshot'),env,async(url,options)=>{
  assert.equal(url,'https://meditrack-trujillo.aminramos17.chatgpt.site/api/snapshot');
  assert.equal(options.redirect,'manual');
  assert.deepEqual(Object.keys(options.headers),['OAI-Sites-Authorization']);
  return Response.json({settings:{chatId:'private',min:15},readings:[{box:'ABIERTA'}],access:{canManage:true}});
 });const data=await r.json();assert.equal(r.status,200);assert.equal('chatId' in data.settings,false);assert.equal(data.access.canManage,false);assert.equal(data.readings[0].box,'ABIERTA');assert.equal(JSON.stringify(data).includes(env.SITE_ACCESS),false);
});
test('writes, unexpected routes and encoded traversal never reach the upstream',async()=>{
 let called=0;const upstream=async()=>{called++;return new Response('bad')};
 for(const path of ['/api/settings','/api/device','/signin-with-chatgpt','/_next/static/%2Fapi%2Fsnapshot'])assert.equal((await serve(new Request('https://public.test'+path),env,upstream)).status,404);
 assert.equal((await serve(new Request('https://public.test/api/snapshot',{method:'POST'}),env,upstream)).status,403);assert.equal(called,0);
});
test('assets stream without origin cookies and forwarded visitor credentials',async()=>{
 const r=await serve(new Request('https://public.test/_next/static/chunks/app.js',{headers:{Cookie:'visitor=secret',Authorization:'Bearer user'}}),env,async(url,o)=>{
  assert.equal(o.headers.Cookie,undefined);assert.equal(o.headers.Authorization,undefined);
  return new Response('console.log(1)',{headers:{'Content-Type':'text/javascript','Set-Cookie':'private=session'}});
 });assert.equal(r.headers.get('Set-Cookie'),null);assert.equal(await r.text(),'console.log(1)');
});
test('upstream sign-in redirects are not sent to visitors and failures hide details',async()=>{
 const r=await serve(new Request('https://public.test/'),env,async()=>new Response(null,{status:302,headers:{Location:'https://login.test/'}}));assert.equal(r.status,503);assert.equal(r.headers.get('Location'),null);
 assert.equal((await serve(new Request('https://public.test/'),{},async()=>{throw Error('private')})).status,503);
});

test('only Telegram-authenticated webhook posts pass through; all other writes stay blocked',async()=>{
 const config={...env,TELEGRAM_WEBHOOK_SECRET:'hook-test'};let called=0;
 const upstream=async(url,options)=>{called++;assert.equal(url,'https://meditrack-trujillo.aminramos17.chatgpt.site/api/telegram/webhook');assert.equal(options.method,'POST');assert.equal(options.headers['X-Telegram-Bot-Api-Secret-Token'],'hook-test');return Response.json({ok:true})};
 for(const secret of ['', 'wrong']){const r=await serve(new Request('https://public.test/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':secret},body:'{}'}),config,upstream);assert.equal(r.status,401)}
 assert.equal(called,0);
 const ok=await serve(new Request('https://public.test/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':'hook-test'},body:'{}'}),config,upstream);assert.equal(ok.status,200);assert.equal(called,1);
 assert.equal((await serve(new Request('https://public.test/api/telegram/setup',{method:'POST',body:'{}'}),config,upstream)).status,403);
});
