type Runtime = Record<string, any>;
const CONFIG_ID=10;
const PUBLIC_URL='https://meditrack-publico.aminramos17.workers.dev';
export async function secretMatches(value:string|null,expected:string|undefined){
  if(!value||!expected)return false;
  const encode=new TextEncoder();
  const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',encode.encode(value)),crypto.subtle.digest('SHA-256',encode.encode(expected))]);
  const aa=new Uint8Array(a),bb=new Uint8Array(b);let different=0;
  for(let i=0;i<aa.length;i++)different|=aa[i]^bb[i];return different===0;
}
export async function telegramConfig(e:Runtime){
  const row=await e.DB.prepare('SELECT json FROM settings WHERE id=?').bind(CONFIG_ID).first();
  const c=row?JSON.parse(row.json):{};
  return {ready:c.ready===true,username:/^[A-Za-z0-9_]{5,32}$/.test(c.username||'')?c.username:null};
}
async function callBot(e:Runtime,method:string,body:unknown){
  if(!e.TELEGRAM_BOT_TOKEN)throw Error('Bot no configurado');
  const response=await fetch('https://api.telegram.org/bot'+e.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  const result:any=await response.json();
  if(!response.ok||!result.ok){const error:any=new Error('Telegram no confirmó la operación');error.status=result.error_code||response.status;error.retryAfter=result.parameters?.retry_after;throw error;}
  return result.result;
}
export async function installTelegram(e:Runtime){
  if(!e.TELEGRAM_WEBHOOK_SECRET)throw Error('Falta secreto webhook');
  await e.DB.batch([
    e.DB.prepare('CREATE TABLE IF NOT EXISTS telegram_subscribers(chat_id TEXT PRIMARY KEY,active INTEGER NOT NULL,updated_at INTEGER NOT NULL)'),
    e.DB.prepare('CREATE TABLE IF NOT EXISTS telegram_updates(update_id INTEGER PRIMARY KEY,received_at INTEGER NOT NULL)'),
    e.DB.prepare('CREATE TABLE IF NOT EXISTS telegram_deliveries(event_id TEXT NOT NULL,chat_id TEXT NOT NULL,text TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL,last_attempt INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(event_id,chat_id))'),
    e.DB.prepare('CREATE INDEX IF NOT EXISTS telegram_delivery_due ON telegram_deliveries(status,next_attempt)')
  ]);
  const me=await callBot(e,'getMe',{});
  if(!/^[A-Za-z0-9_]{5,32}$/.test(me.username||''))throw Error('Bot sin nombre válido');
  const previous=await telegramConfig(e);
  if(!previous.ready){
    const legacy=await e.DB.prepare('SELECT json FROM settings WHERE id=1').first();
    const chatId=legacy?String(JSON.parse(legacy.json).chatId||''):'';
    if(/^\d+$/.test(chatId))await e.DB.prepare('INSERT OR IGNORE INTO telegram_subscribers(chat_id,active,updated_at) VALUES(?,1,?)').bind(chatId,Date.now()).run();
  }
  await callBot(e,'setWebhook',{url:PUBLIC_URL+'/api/telegram/webhook',secret_token:e.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message'],max_connections:1,drop_pending_updates:false});
  await e.DB.prepare('INSERT INTO settings(id,json) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').bind(CONFIG_ID,JSON.stringify({ready:true,username:me.username})).run();
  return {ok:true,username:me.username};
}
export async function telegramHealth(e:Runtime){
  const config=await telegramConfig(e);
  if(!config.ready)return {ready:false};
  const hook=await callBot(e,'getWebhookInfo',{});
  const count=await e.DB.prepare('SELECT COUNT(*) AS count FROM telegram_subscribers WHERE active=1').first();
  return {ready:true,username:config.username,subscribers:Number(count?.count||0),webhookCorrect:hook.url===PUBLIC_URL+'/api/telegram/webhook',pendingUpdates:hook.pending_update_count,lastError:hook.last_error_message||null};
}
export async function handleTelegramUpdate(e:Runtime,update:any){
  if(!Number.isSafeInteger(update?.update_id)||update.update_id<0)return {ok:true};
  const msg=update.message;
  if(msg?.chat?.type!=='private'||String(msg.chat.id)!==String(msg.from?.id)||typeof msg.text!=='string')return {ok:true};
  const text=msg.text.trim();const start=/^\/start(?:@\w+)?\s+meditrack$/i.test(text);
  const stop=/^\/(?:stop|salir)(?:@\w+)?$/i.test(text);
  const status=/^\/(?:estado|status)(?:@\w+)?$/i.test(text);
  const help=/^\/(?:start|help)(?:@\w+)?$/i.test(text);
  if(!start&&!stop&&!status&&!help)return {ok:true};
  const chatId=String(msg.chat.id);if(!/^\d+$/.test(chatId))return {ok:true};
  const seen=await e.DB.prepare('SELECT update_id FROM telegram_updates WHERE update_id=?').bind(update.update_id).first();
  if(seen)return {ok:true,duplicate:true};
  let reply='MEDI TRACK · Para recibir alertas de la Caja 01, abre '+PUBLIC_URL+' y pulsa Recibir alertas en Telegram. /estado consulta tu suscripción; /stop la cancela.';
  if(start){
    const existing=await e.DB.prepare('SELECT active FROM telegram_subscribers WHERE chat_id=?').bind(chatId).first();
    const count=await e.DB.prepare('SELECT COUNT(*) AS count FROM telegram_subscribers WHERE active=1').first();
    if(!existing?.active&&Number(count?.count||0)>=100)reply='El grupo de avisos de MEDI TRACK está completo. Contacta al responsable del proyecto.';
    else{
      await e.DB.prepare('INSERT INTO telegram_subscribers(chat_id,active,updated_at) VALUES(?,1,?) ON CONFLICT(chat_id) DO UPDATE SET active=1,updated_at=excluded.updated_at').bind(chatId,Date.now()).run();
      reply='Suscripción activada a MEDI TRACK · Caja 01. Recibirás avisos de apertura, cierre y movimiento brusco, con los avisos habilitados. Temperatura y humedad requieren configurar y confirmar sus rangos del producto. No se envían incidentes anteriores. Para dejar de recibirlos, envía /stop. Para consultar tu suscripción, /estado.';
    }
  }else if(stop){
    await e.DB.batch([
      e.DB.prepare('UPDATE telegram_subscribers SET active=0,updated_at=? WHERE chat_id=?').bind(Date.now(),chatId),
      e.DB.prepare("UPDATE telegram_deliveries SET status='cancelado' WHERE chat_id=? AND status IN ('pendiente','reintento')").bind(chatId)
    ]);
    reply='Suscripción cancelada. Ya no recibirás nuevas alertas de MEDI TRACK. Puedes volver a suscribirte desde '+PUBLIC_URL;
  }else if(status){
    const row=await e.DB.prepare('SELECT active FROM telegram_subscribers WHERE chat_id=?').bind(chatId).first();
    reply=row?.active?'Tu suscripción a MEDI TRACK · Caja 01 está activa. /stop para cancelarla.':'No tienes una suscripción activa. Abre '+PUBLIC_URL+' y pulsa Recibir alertas en Telegram.';
  }
  const inserted=await e.DB.prepare('INSERT OR IGNORE INTO telegram_updates(update_id,received_at) VALUES(?,?)').bind(update.update_id,Date.now()).run();
  if(inserted.meta.changes){try{await callBot(e,'sendMessage',{chat_id:chatId,text:reply})}catch{}}
  return {ok:true};
}
export async function enqueueTelegram(e:Runtime,eventId:string,message:string,legacy:()=>Promise<unknown>){
  const config=await telegramConfig(e);
  if(!config.ready){await legacy();return 'enviado';}
  const subscribers=await e.DB.prepare('SELECT chat_id FROM telegram_subscribers WHERE active=1 LIMIT 100').all();
  if(!subscribers.results.length)return 'sin suscriptores';
  await e.DB.batch(subscribers.results.map((s:any)=>e.DB.prepare("INSERT OR IGNORE INTO telegram_deliveries(event_id,chat_id,text,status,next_attempt) VALUES(?,?,?,'pendiente',?)").bind(eventId,s.chat_id,message,Date.now())));
  await drainTelegram(e);
  return null; // Per-recipient delivery owns the event's aggregate status.
}
export async function drainTelegram(e:Runtime){
  const config=await telegramConfig(e);if(!config.ready)return;
  const now=Date.now();
  // An interrupted send is uncertain: do not resend blindly and duplicate it.
  await e.DB.prepare("UPDATE telegram_deliveries SET status='incierto' WHERE status='enviando' AND last_attempt<?").bind(now-60000).run();
  const jobs=await e.DB.prepare("SELECT d.* FROM telegram_deliveries d JOIN telegram_subscribers s ON s.chat_id=d.chat_id WHERE s.active=1 AND d.status IN ('pendiente','reintento') AND d.next_attempt<=? ORDER BY d.next_attempt LIMIT 10").bind(now).all();
  const changed=new Set<string>();
  for(let offset=0;offset<jobs.results.length;offset+=5){
    await Promise.all(jobs.results.slice(offset,offset+5).map(async(job:any)=>{
      const claim=await e.DB.prepare("UPDATE telegram_deliveries SET status='enviando',attempts=attempts+1,last_attempt=? WHERE event_id=? AND chat_id=? AND status IN ('pendiente','reintento') AND next_attempt<=?").bind(Date.now(),job.event_id,job.chat_id,Date.now()).run();
      if(!claim.meta.changes)return;changed.add(job.event_id);
      let status='enviado',next=0;
      try{await callBot(e,'sendMessage',{chat_id:job.chat_id,text:job.text})}catch(error:any){
        if(error.status===403||error.status===400){status='fallido';await e.DB.prepare('UPDATE telegram_subscribers SET active=0,updated_at=? WHERE chat_id=?').bind(Date.now(),job.chat_id).run();}
        else if((error.status===429||error.status>=500)&&job.attempts<2){status='reintento';next=Date.now()+Math.max(2,Number(error.retryAfter)||5)*1000;}
        else status=error.status?'fallido':'incierto';
      }
      await e.DB.prepare('UPDATE telegram_deliveries SET status=?,next_attempt=? WHERE event_id=? AND chat_id=?').bind(status,next,job.event_id,job.chat_id).run();
    }));
    if(offset+5<jobs.results.length)await new Promise(resolve=>setTimeout(resolve,300));
  }
  for(const eventId of changed){
    await e.DB.prepare(`UPDATE events SET delivery=CASE
      WHEN EXISTS(SELECT 1 FROM telegram_deliveries WHERE event_id=? AND status IN ('pendiente','reintento','enviando')) THEN 'pendiente'
      WHEN NOT EXISTS(SELECT 1 FROM telegram_deliveries WHERE event_id=? AND status!='enviado') THEN 'enviado'
      WHEN EXISTS(SELECT 1 FROM telegram_deliveries WHERE event_id=? AND status='enviado') THEN 'parcial'
      WHEN NOT EXISTS(SELECT 1 FROM telegram_deliveries WHERE event_id=? AND status!='cancelado') THEN 'cancelado'
      ELSE 'fallido' END WHERE id=?`).bind(eventId,eventId,eventId,eventId,eventId).run();
  }
}
