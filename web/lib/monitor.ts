import {telegramConfig,enqueueTelegram,drainTelegram} from './telegram-subscribers';
import {env,waitUntil} from 'cloudflare:workers';
export const defaults={profile:'ambiente',min:15,max:25,delay:30,confirmed:false,humidityMin:null,humidityMax:null,humidityDelay:30,humidityConfirmed:false,telegramEnabled:false,chatId:''};
export function runtime(){return env as unknown as Record<string,any>}
export async function settings(){const r=await runtime().DB.prepare('SELECT json FROM settings WHERE id=1').first();return r?{...defaults,...JSON.parse(r.json)}:defaults}
export async function snapshot(){const e=runtime();const s=await settings();const bot=await telegramConfig(e);return {settings:s,readings:(await e.DB.prepare("SELECT * FROM readings WHERE source='live' ORDER BY time DESC LIMIT 500").all()).results.reverse(),events:(await e.DB.prepare("SELECT * FROM events WHERE source='live' ORDER BY time DESC LIMIT 100").all()).results,services:{telegramBotUsername:bot.username,telegramSubscriptionReady:bot.ready,ai:true,telegram:!!e.TELEGRAM_BOT_TOKEN&&!!s.chatId,device:!!e.DEVICE_API_KEY}}}
export async function telegram(message:string){const e=runtime(),s=await settings();if(!e.TELEGRAM_BOT_TOKEN||!s.chatId)throw Error('Configura el bot de Telegram y vincula tu chat.');const r=await fetch('https://api.telegram.org/bot'+e.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:s.chatId,text:message}),signal:AbortSignal.timeout(10000)});const j:any=await r.json();if(!r.ok||!j.ok)throw Error('Telegram no confirmó el envío. Revisa el bot y el chat.');return true}
export function validateReading(b:any){if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(b.id)||typeof b.temperature!=='number'||!Number.isFinite(b.temperature)||b.temperature< -50||b.temperature>100||typeof b.humidity!=='number'||!Number.isFinite(b.humidity)||b.humidity<0||b.humidity>100||!['ABIERTA','CERRADA'].includes(b.box)||!['NORMAL','MOVIMIENTO BRUSCO','POSIBLE CAIDA','CALIBRANDO','ERROR MPU6050'].includes(b.movement))throw Error('Lectura inválida');}
export async function ingest(b:any,source:string){validateReading(b);const e=runtime(),s=await settings();const prev:any=await e.DB.prepare('SELECT * FROM readings WHERE source=? ORDER BY time DESC LIMIT 1').bind(source).first();const now=new Date().toISOString();const result=await e.DB.prepare('INSERT OR IGNORE INTO readings(id,time,temperature,humidity,box,movement,source) VALUES(?,?,?,?,?,?,?)').bind(b.id,now,b.temperature,b.humidity,b.box,b.movement,source).run();if(!result.meta.changes)return {duplicate:true};const emit=async(kind:string,message:string)=>{
  const id=b.id+'_'+kind;
  const delivery=source==='demo'?'demo':s.telegramEnabled?'pendiente':'desactivado';
  const inserted=await e.DB.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?)').bind(id,now,kind,message,source,delivery).run();
  if(inserted.meta.changes&&source==='live'&&s.telegramEnabled){
    waitUntil((async()=>{
      let outcome='fallido';
      try{const text='MEDI TRACK · Caja 01 · Trujillo\n'+message+'\n'+new Date(now).toLocaleString('es-PE',{timeZone:'America/Lima'})+'\nEvento: '+id;const result=await enqueueTelegram(e,id,text,()=>telegram(text));if(result===null)return;outcome=result;}catch{}
      await e.DB.prepare('UPDATE events SET delivery=? WHERE id=?').bind(outcome,id).run();
    })().catch(()=>console.error('No se pudo actualizar entrega de evento')));
  }
};

if(prev&&prev.box!==b.box)await emit(b.box==='ABIERTA'?'box_open':'box_closed',b.box==='ABIERTA'?'Caja abierta: se detectó la apertura de la tapa.':'Caja cerrada: se detectó el cierre de la tapa.');
const stateKey=source==='demo'?3:2;const stateRow:any=await e.DB.prepare('SELECT json FROM settings WHERE id=?').bind(stateKey).first();let state=stateRow?JSON.parse(stateRow.json):{since:null,alerted:false,side:null};const previousHumidity=state.humidity;let movementAlerted=typeof state.movementAlerted==='boolean'?state.movementAlerted:!!prev&&['MOVIMIENTO BRUSCO','POSIBLE CAIDA'].includes(prev.movement);
if(b.movement==='NORMAL')movementAlerted=false;
else if(['MOVIMIENTO BRUSCO','POSIBLE CAIDA'].includes(b.movement)&&!movementAlerted){await emit('movement',b.movement==='POSIBLE CAIDA'?'Posible caída detectada. Revisar caja y contenido.':'Movimiento brusco detectado. Revisar caja y contenido.');movementAlerted=true;}
const side=b.temperature<s.min?'baja':b.temperature>s.max?'alta':null;const recent=prev&&Date.parse(now)-Date.parse(prev.time)<15000;if(!s.confirmed){state={since:null,alerted:false,side:null}}else if(side){if(!recent||state.side!==side)state={since:now,alerted:false,side};if(!state.alerted&&Date.parse(now)-Date.parse(state.since)>=s.delay*1000){state.alerted=true;await emit('temperature','Temperatura '+side+': '+b.temperature+' °C. Rango configurado '+s.min+'–'+s.max+' °C.')}}else{if(state.alerted)await emit('recovery','Temperatura nuevamente en rango: '+b.temperature+' °C.');state={since:null,alerted:false,side:null}}
let humidity=previousHumidity||{since:null,alerted:false,side:null};
const humidityConfigured=s.humidityConfirmed&&typeof s.humidityMin==='number'&&Number.isFinite(s.humidityMin)&&typeof s.humidityMax==='number'&&Number.isFinite(s.humidityMax)&&s.humidityMin>=0&&s.humidityMax<=100&&s.humidityMin<s.humidityMax;
const humiditySide=humidityConfigured?(b.humidity<s.humidityMin?'baja':b.humidity>s.humidityMax?'alta':null):null;
if(!humidityConfigured)humidity={since:null,alerted:false,side:null};
else if(humiditySide){if(!recent||humidity.side!==humiditySide)humidity={since:now,alerted:false,side:humiditySide};if(!humidity.alerted&&Date.parse(now)-Date.parse(humidity.since)>=s.humidityDelay*1000){humidity.alerted=true;await emit('humidity','Humedad '+humiditySide+': '+b.humidity+' %. Rango configurado '+s.humidityMin+'–'+s.humidityMax+' %.');}}
else{if(humidity.alerted)await emit('humidity_recovery','Humedad nuevamente en rango: '+b.humidity+' %.');humidity={since:null,alerted:false,side:null};}
state.humidity=humidity;
state.movementAlerted=movementAlerted;
if(source==='live'&&s.telegramEnabled){const config=await telegramConfig(e);if(config.ready)waitUntil(drainTelegram(e).catch(()=>console.error('No se pudo procesar cola Telegram')));}
await e.DB.prepare('INSERT INTO settings(id,json) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').bind(stateKey,JSON.stringify(state)).run();return {ok:true}}
