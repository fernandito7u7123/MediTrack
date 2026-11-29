export const topics = [
  {id:'summary', examples:['Resume las últimas lecturas de la caja','¿Cómo va mi monitoreo?','Dame un resumen de mis registros']},
  {id:'temperature', examples:['¿Qué temperatura hay en la caja?','¿Hubo temperaturas fuera del rango?','¿Se calentó o enfrió demasiado el contenido?']},
  {id:'humidity', examples:['¿Cuál es la humedad?','¿Qué porcentaje de humedad registra el sensor?']},
  {id:'movement', examples:['¿Hubo movimientos bruscos o caídas?','¿La caja sufrió alguna sacudida?','¿Cuántos incidentes de movimiento se registraron?']},
  {id:'box', examples:['¿La caja está abierta o cerrada?','¿Se abrió la tapa del recipiente?']},
  {id:'connection', examples:['¿Está conectado el ESP32?','¿Por qué no llegan lecturas?','¿El dispositivo está enviando datos?']},
  {id:'telegram', examples:['¿Cómo recibo las alertas en Telegram?','¿Por qué no me llega el mensaje al celular?','¿Están activadas las notificaciones?']},
  {id:'calibration', examples:['¿Cómo detecta el MPU6050 un movimiento brusco?','¿Por qué mover un poco la caja no debe alertar?','¿Cómo se calibra el sensor de movimiento?']},
  {id:'sensors', examples:['¿Qué sensores usa MEDI TRACK?','¿Para qué sirve el DHT11?','¿Cómo funcionan los sensores de mi proyecto?']},
  {id:'storage', examples:['¿A qué temperatura se conservan los medicamentos?','¿Cómo configuro el rango de conservación?','¿Se guardan todos los medicamentos en refrigeración?']},
  {id:'export', examples:['¿Cómo descargo el historial?','¿Cómo exporto las mediciones a Excel?']},
  {id:'demo', examples:['¿Qué es el modo demostración?','¿Los datos de prueba son reales?']},
  {id:'about', examples:['¿Cómo funciona esta inteligencia artificial?','¿Este asistente cuesta dinero?','¿Quién responde mis preguntas?']},
] as const;
export type Topic = typeof topics[number]['id'];
export const normalize=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function basicTopic(question:string):Topic|null {
  const q=normalize(question);
  if(/dosis|tomar|ingerir|inyectar|recetar|diagnost|curar|apto para|puedo usar/.test(q))return null;
  if(/calibr|mpu|movimiento suave|mover un poco/.test(q))return 'calibration';
  if(/telegram|notificacion|celular|mensaj/.test(q))return 'telegram';
  if(/conserv|refriger|medicamento|rango|limite/.test(q)&&!/hubo|fuera|registro|lectura/.test(q))return 'storage';
  if(/temperatura|calento|calor|enfrio|fuera del rango/.test(q))return 'temperature';
  if(/humedad/.test(q))return 'humidity';
  if(/movimiento|caida|sacudida|golpe/.test(q))return 'movement';
  if(/abierta|cerrada|tapa|abrio/.test(q))return 'box';
  if(/conect|wifi|no llegan|sin datos|esp32/.test(q))return 'connection';
  if(/sensor|dht11/.test(q))return 'sensors';
  if(/export|descarg.*historial|csv|excel/.test(q))return 'export';
  if(/demo|simulad|datos de prueba/.test(q))return 'demo';
  if(/inteligencia|asistente|gratis|gratuit|dinero|cuesta/.test(q))return 'about';
  if(/resum|monitoreo|lecturas|registros|como va/.test(q))return 'summary';
  return null;
}
export function restricted(question:string){return /dosis|tomar|ingerir|inyectar|recetar|diagnost|curar|apto para|puedo usar/.test(normalize(question))}
export const outside='Puedo ayudarte con temperatura, humedad, caja, movimiento, conexión del ESP32, Telegram y uso de MEDI TRACK. No tengo información suficiente para responder esa pregunta. Prueba una de las preguntas sugeridas.';
export function answerTopic(topic:Topic,data:any,source:'live'|'demo',question='',now=Date.now()) {
  const s=data.settings;
  const all=(data.readings||[]).filter((r:any)=>r.source===source).sort((a:any,b:any)=>Date.parse(a.time)-Date.parse(b.time));
  const q=normalize(question); let since=0,period='Registros disponibles (hasta las últimas 500 lecturas compartidas entre ambos orígenes).';
  if(/ayer|semana|mes|20\d{2}-\d/.test(q))return 'Por ahora puedo consultar los registros disponibles, hoy o la última hora. Para otros períodos revisa el historial y exporta el CSV; no puedo asegurar que esté todo el período solicitado.';
  if(/ultima hora/.test(q)){since=now-3600000;period='Período: última hora, dentro de los registros disponibles.'}
  else if(/hoy/.test(q)){const d=new Date(now-5*3600000);since=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),5);period='Período: hoy, hora de Lima, dentro de los registros disponibles.'}
  const rows=all.filter((r:any)=>Date.parse(r.time)>=since);
  const ev=(data.events||[]).filter((e:any)=>e.source===source&&Date.parse(e.time)>=since);
  const last=rows.at(-1),fmt=(n:number)=>n.toFixed(1),date=(v:string)=>new Date(v).toLocaleString('es-PE',{timeZone:'America/Lima'});
  const prefix=(source==='demo'?'DEMOSTRACIÓN: estos datos son simulados.':'DATOS REALES.')+'\n'+period;
  const freshness=last?'Última lectura: '+date(last.time)+(now-Date.parse(last.time)>20000?' · dato antiguo; no describe el estado actual.':' · lectura reciente.'):'No hay lecturas de este origen en el período consultado.';
  const wrap=(text:string)=>prefix+'\n'+freshness+'\n\n'+text;
  if(topic==='about')return 'Soy un asistente especializado de MEDI TRACK. La IA semántica reconoce el tema de tu pregunta en el navegador; las respuestas se forman con una guía del proyecto y cálculos de tus lecturas. No soy un modelo conversacional general. No uso una API de pago ni necesito saldo. No modifico ajustes ni envío mensajes por mi cuenta.';
  if(topic==='sensors')return 'El DHT11 mide temperatura y humedad. El sensor magnético indica si la caja está abierta o cerrada. El MPU6050 mide aceleración y giro para detectar sacudidas. El ESP32 enviará las lecturas por Wi-Fi a esta web; la conexión y calibración física siguen pendientes de prueba.';
  if(topic==='calibration')return 'Mover la caja suavemente no debería disparar una alerta. El firmware debe distinguir aceleración por gravedad, ruido y cambios bruscos, usando una referencia en reposo, umbral y persistencia. La web recibe NORMAL, MOVIMIENTO BRUSCO, POSIBLE CAIDA, CALIBRANDO o ERROR MPU6050; no calcula ni calibra el sensor. Solo registra un nuevo incidente de movimiento después de volver a NORMAL. Una posible caída requiere comprobación física. Al arrancar se calibra en reposo. Mientras aparece CALIBRANDO o ERROR MPU6050, el movimiento no está validado; la tapa y el DHT11 pueden seguir reportando.';
  if(topic==='storage')return 'No existe un rango único para todos los medicamentos: usa el indicado en su envase o ficha. En Conservación puedes elegir una referencia y ajustar los límites. Perfil actual: '+s.min+'–'+s.max+' °C; '+(s.confirmed?'confirmado por el usuario.':'todavía sin confirmar.')+' La alerta térmica requiere permanecer fuera de rango durante '+s.delay+' segundos con lecturas continuas. No puedo decidir si un producto afectado es apto para usar. Fuente: norma DIGEMID enlazada en Conservación.';
  if(topic==='telegram')return 'Telegram: '+(data.services?.telegram?'chat vinculado.':'pendiente de vincular.')+' Avisos automáticos: '+(s.telegramEnabled?'habilitados.':'desactivados.')+' Alertas térmicas: '+(s.confirmed?'rango confirmado.':'falta confirmar el rango en Conservación.')+' Usa Telegram → Enviar prueba al celular para comprobar el envío. Los datos de demostración no envían avisos automáticos; los reales requieren un ESP32 conectado. Un evento marcado fallido no se ha entregado y no se reintenta automáticamente.';
  if(topic==='export')return 'Abre Historial, elige Datos reales o Demostración y pulsa Exportar CSV. El archivo incluye las lecturas disponibles de ese origen; no necesariamente todo el histórico almacenado. Puedes abrirlo con Excel.';
  if(topic==='demo')return 'La demostración genera lecturas identificadas como simuladas, separadas de las reales. Sirve para probar tarjetas y ventanas de movimiento sin conectar el ESP32. No envía alertas automáticas a Telegram. El botón de prueba de Telegram sí envía un mensaje a tu chat vinculado.';
  if(topic==='connection'){const real=all.at(-1);return wrap(source==='demo'?'La demostración no demuestra que el ESP32 esté conectado. Cambia a Datos reales.':real&&now-Date.parse(real.time)<=20000?'Se recibieron datos reales hace menos de 20 segundos. Esto confirma recepción reciente, no garantiza la siguiente lectura.':'No hay recepción real reciente. Comprueba alimentación, Wi-Fi y configuración del dispositivo. La integración física del ESP32 sigue pendiente de prueba.')}
  if(!last)return wrap('Conecta el dispositivo para recibir mediciones reales o selecciona Demostración para consultar las pruebas. No voy a inventar valores.');
  const outsideCount=rows.filter((r:any)=>r.temperature<s.min||r.temperature>s.max).length;
  const temperatures=rows.map((r:any)=>r.temperature);
  if(topic==='temperature')return wrap('Última temperatura: '+fmt(last.temperature)+' °C. Mínima: '+fmt(Math.min(...temperatures))+' °C; máxima: '+fmt(Math.max(...temperatures))+' °C; promedio: '+fmt(temperatures.reduce((a:number,b:number)=>a+b,0)/rows.length)+' °C.\n'+outsideCount+' de '+rows.length+' lecturas fuera del rango actual '+s.min+'–'+s.max+' °C. Esto cuenta lecturas, no incidentes ni duración continua. Se comparan con los límites actuales, aunque hayan cambiado desde la medición.');
  if(topic==='humidity')return wrap('Última humedad: '+fmt(last.humidity)+' %. El sistema no tiene un umbral de alerta por humedad configurado; no puedo clasificarla como adecuada para un producto sin su especificación.');
  if(topic==='box')return wrap('La última lectura indica caja '+last.box.toLowerCase()+'. En este período hay '+rows.filter((r:any)=>r.box==='ABIERTA').length+' lecturas con caja abierta; no equivalen al número de aperturas.');
  if(topic==='movement')return wrap(ev.filter((e:any)=>e.kind==='movement').length+' incidentes de movimiento en los eventos disponibles (hasta 100 eventos entre ambos orígenes). Último estado: '+last.movement+'.\n'+rows.filter((r:any)=>['MOVIMIENTO BRUSCO','POSIBLE CAIDA'].includes(r.movement)).length+' lecturas indican movimiento brusco o posible caída. Varias lecturas pueden pertenecer al mismo incidente. Una señal no confirma daños en el contenido.');
  return wrap(rows.length+' lecturas consultadas.\nTemperatura: '+fmt(last.temperature)+' °C; humedad: '+fmt(last.humidity)+' %.\nCaja: '+last.box+'; movimiento: '+last.movement+'.\n'+outsideCount+' lecturas fuera del rango actual '+s.min+'–'+s.max+' °C.\n'+ev.filter((e:any)=>e.kind==='movement').length+' incidentes de movimiento en los eventos disponibles.');
}
