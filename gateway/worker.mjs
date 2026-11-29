const ORIGIN = 'https://meditrack-trujillo.aminramos17.chatgpt.site';
const allowed = path => path === '/' || path === '/api/snapshot' || path === '/medi-ai-worker.js' || path === '/favicon.svg' || /^\/_next\/static\/[a-zA-Z0-9_./-]+$/.test(path);
const fail = (message, status) => Response.json({error: message}, {status, headers: {'Cache-Control':'no-store'}});
export async function serve(request, env, upstream = fetch) {
  const url = new URL(request.url);
  if(url.pathname==='/api/telegram/webhook'){
    if(request.method!=='POST')return fail('Método no disponible.',405);
    const received=request.headers.get('X-Telegram-Bot-Api-Secret-Token');
    if(!received||!env.TELEGRAM_WEBHOOK_SECRET)return fail('No autorizado.',401);
    const encoder=new TextEncoder();
    const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',encoder.encode(received)),crypto.subtle.digest('SHA-256',encoder.encode(env.TELEGRAM_WEBHOOK_SECRET))]);
    const aa=new Uint8Array(a),bb=new Uint8Array(b);let different=0;for(let i=0;i<aa.length;i++)different|=aa[i]^bb[i];
    if(different)return fail('No autorizado.',401);
    if(!env.SITE_ACCESS)return fail('Servicio no disponible.',503);
    try{
      const response=await upstream(ORIGIN+url.pathname,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+env.SITE_ACCESS,'X-Telegram-Bot-Api-Secret-Token':received},body:request.body,signal:AbortSignal.timeout(18000)});
      if(response.status>=300&&response.status<400){await response.body?.cancel();return fail('Servicio no disponible.',503);}
      return new Response(response.body,{status:response.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    }catch{return fail('Servicio temporalmente no disponible.',503);}
  }
  if (!['GET', 'HEAD'].includes(request.method)) return fail('La consulta pública no permite modificar datos.', 403);
  if (url.pathname.includes('%') || !allowed(url.pathname)) return fail('Ruta no disponible.', 404);
  if (!env.SITE_ACCESS) return fail('Monitoreo temporalmente no disponible.', 503);
  try {
    const response = await upstream(ORIGIN + url.pathname, {
      method: request.method, redirect: 'manual',
      headers: {'OAI-Sites-Authorization':'Bearer ' + env.SITE_ACCESS},
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      await response.body?.cancel();
      return fail('No se pudo consultar el monitoreo. Vuelve a intentar.', 503);
    }
    const headers = new Headers({
      'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
      'Cache-Control': url.pathname.startsWith('/_next/static/') ? 'public,max-age=86400,immutable' : 'no-store',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'X-Frame-Options':'SAMEORIGIN'
    });
    if (url.pathname === '/api/snapshot' && request.method !== 'HEAD') {
      const data = await response.json();
      delete data.settings?.chatId;
      data.access = {canManage:false};
      return Response.json(data, {headers});
    }
    return new Response(response.body, {status: response.status, headers});
  } catch {
    return fail('Conexión al monitoreo temporalmente no disponible.', 503);
  }
}
export default {fetch(request, env) {return serve(request, env);}};
