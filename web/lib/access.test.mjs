import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
const module={exports:{}};
const source=await readFile(new URL('./access.ts',import.meta.url),'utf8');
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports});
const {canManage,visitorSnapshot}=module.exports;
const env={ADMIN_EMAILS:'owner@example.test'};
test('anonymous and unrelated signed-in visitors cannot manage',()=>{
  assert.equal(canManage(new Request('https://example.test'),env),false);
  assert.equal(canManage(new Request('https://example.test',{headers:{'oai-authenticated-user-id':'other','oai-authenticated-user-email':'other@example.test'}}),env),false);
  assert.equal(canManage(new Request('https://example.test',{headers:{'oai-authenticated-user-email':'owner@example.test'}}),env),false);
});
test('verified configured admin can manage; missing allowlist fails closed',()=>{
  const req=new Request('https://example.test',{headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'OWNER@example.test'}});
  assert.equal(canManage(req,env),true);
  assert.equal(canManage(req,{}),false);
});
test('public snapshot preserves sensor data and hides Telegram chat identifier',()=>{
  const data={settings:{chatId:'private-chat',min:15},readings:[{box:'ABIERTA'}],events:[]};
  const result=visitorSnapshot(data,false);
  assert.equal('chatId' in result.settings,false);
  assert.equal(result.readings[0].box,'ABIERTA');
  assert.equal(result.access.canManage,false);
  assert.equal(data.settings.chatId,'private-chat');
});
