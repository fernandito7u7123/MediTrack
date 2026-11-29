import {secretMatches,installTelegram,telegramHealth,handleTelegramUpdate} from '@/lib/telegram-subscribers';
import {canManage,visitorSnapshot} from '@/lib/access';
import {runtime,settings,snapshot,telegram,ingest,defaults} from '@/lib/monitor';
export const dynamic='force-dynamic';const json=(o:any,status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store'}});
async function run(req:Request){const path=new URL(req.url).pathname;const e=runtime();try{
if(path==='/api/device'&&req.method==='POST'){if(!e.DEVICE_API_KEY||req.headers.get('Authorization')!=='Bearer '+e.DEVICE_API_KEY)return json({error:'Dispositivo no autorizado'},401);return json(await ingest(await req.json(),'live'))}
if(path==='/api/telegram/webhook'&&req.method==='POST'){if(!await secretMatches(req.headers.get('X-Telegram-Bot-Api-Secret-Token'),e.TELEGRAM_WEBHOOK_SECRET))return json({error:'No autorizado'},401);return json(await handleTelegramUpdate(e,await req.json()));}
if(path==='/api/telegram/setup'&&req.method==='POST'){if(!await secretMatches(req.headers.get('Authorization'),e.TELEGRAM_SETUP_SECRET?'Bearer '+e.TELEGRAM_SETUP_SECRET:undefined))return json({error:'No autorizado'},401);return json(await installTelegram(e));}
if(path==='/api/telegram/health'&&req.method==='POST'){if(!await secretMatches(req.headers.get('Authorization'),e.TELEGRAM_SETUP_SECRET?'Bearer '+e.TELEGRAM_SETUP_SECRET:undefined))return json({error:'No autorizado'},401);return json(await telegramHealth(e));}
const manage=canManage(req,e);
if(req.method==='GET'&&path==='/api/snapshot')return json(visitorSnapshot(await snapshot(),manage));
if(!manage)return json({error:'Solo el administrador puede cambiar la configuración.'},403);
if(req.method!=='POST')return json({error:'Ruta no disponible'},404);
if(req.headers.get('Origin')!==new URL(req.url).origin)return json({error:'Origen no autorizado'},403);
const body:any=await req.json();
if(path==='/api/settings'){const s=await settings();if(!Number.isFinite(body.min)||!Number.isFinite(body.max)||body.min>=body.max||body.min< -50||body.max>100||!Number.isInteger(body.delay)||body.delay<0||body.delay>3600)return json({error:'Revisa los límites y el tiempo de espera.'},400);const hmin=body.humidityMin??null,hmax=body.humidityMax??null,hdelay=body.humidityDelay??30;const blankHumidity=hmin===null&&hmax===null;if((!blankHumidity&&(!Number.isFinite(hmin)||!Number.isFinite(hmax)||hmin<0||hmax>100||hmin>=hmax))||(body.humidityConfirmed===true&&blankHumidity)||!Number.isInteger(hdelay)||hdelay<0||hdelay>3600)return json({error:'Revisa el rango de humedad (0–100 %) y su tiempo de espera.'},400);const next={...s,humidityMin:hmin,humidityMax:hmax,humidityDelay:hdelay,humidityConfirmed:body.humidityConfirmed===true,profile:String(body.profile).slice(0,50),min:body.min,max:body.max,delay:body.delay,confirmed:body.confirmed===true,telegramEnabled:body.telegramEnabled===true};await e.DB.batch([e.DB.prepare('INSERT INTO settings(id,json) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').bind(JSON.stringify(next)),e.DB.prepare('DELETE FROM settings WHERE id IN (2,3)')]);return json({ok:true})}
if(path==='/api/demo')return json({error:'Modo de demostración retirado. Solo se reciben lecturas del ESP32.'},410);
if(path==='/api/telegram/test'){await telegram('MEDI TRACK · Mensaje de prueba. Telegram está vinculado. Este mensaje no es una alerta real.');return json({ok:true,message:'Telegram confirmó el envío del mensaje de prueba.'})}
if(path==='/api/telegram/link')return json({error:'La suscripción se realiza ahora desde el bot. Abre Telegram y usa el enlace de la web.'},410);
if(path==='/api/ai')return json({error:'El asistente gratuito funciona en tu navegador. Abre Asistente IA.'},410);
return json({error:'Ruta no disponible'},404);
}catch{return json({error:'No se pudo completar la operación. Revisa la configuración y vuelve a intentarlo.'},500)}}
export const GET=run;export const POST=run;
