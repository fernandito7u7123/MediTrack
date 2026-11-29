'use client';
import {useEffect,useRef,useState} from 'react';
import {Sparkles,Send} from 'lucide-react';
import {answerTopic,basicTopic,outside,restricted,type Topic} from '../lib/assistant-knowledge';

type Message={question:string;answer:string;method:string};
export default function FreeAssistant({getSnapshot}:{getSnapshot:()=>Promise<any>}){
  const [status,Status]=useState<'idle'|'loading'|'ready'|'error'>('idle');
  const [progress,Progress]=useState(''),[question,Q]=useState(''),[messages,Messages]=useState<Message[]>([]);
  const [busy,Busy]=useState(false),[source]=useState<'live'>('live'),[error,ErrorText]=useState('');
  const worker=useRef<Worker|null>(null),sequence=useRef(0);
  const pending=useRef(new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>());
  const loadTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function stop(){worker.current?.terminate();worker.current=null;clearTimeout(loadTimer.current);for(const p of pending.current.values()){clearTimeout(p.timer);p.reject(new Error('IA detenida.'))}pending.current.clear()}
  useEffect(()=>()=>stop(),[]);
  function activate(){
    stop();Status('loading');Progress('Preparando descarga del modelo…');ErrorText('');
    try{
      const w=new Worker('/medi-ai-worker.js?v=1',{type:'module'});worker.current=w;
      const fail=()=>{stop();Status('error');Progress('No se pudo activar la IA en este dispositivo. Las consultas básicas siguen disponibles.');};
      w.onerror=fail;
      w.onmessage=({data})=>{
        if(data.type==='progress')Progress(data.text);
        if(data.type==='ready'){clearTimeout(loadTimer.current);Status('ready');Progress('Modelo listo: las preguntas se interpretan en este dispositivo.');}
        if(data.type==='error'){if(data.id){const p=pending.current.get(data.id);if(p){clearTimeout(p.timer);pending.current.delete(data.id);p.reject(new Error(data.text))}}else fail()}
        if(data.type==='result'){const p=pending.current.get(data.id);if(p){clearTimeout(p.timer);pending.current.delete(data.id);p.resolve(data)}}
      };
      loadTimer.current=setTimeout(fail,300000);w.postMessage({type:'load'});
    }catch(e){console.error('No se pudo iniciar el worker de IA',e);Status('error');Progress('Este navegador no pudo iniciar la IA. Usa las consultas básicas.');}
  }
  function classify(text:string){return new Promise<any>((resolve,reject)=>{const id=++sequence.current;const timer=setTimeout(()=>{pending.current.delete(id);reject(new Error('La IA tardó demasiado. Vuelve a intentarlo o usa una pregunta sugerida.'))},30000);pending.current.set(id,{resolve,reject,timer});worker.current!.postMessage({type:'classify',id,text})})}
  async function ask(e:React.FormEvent){
    e.preventDefault();const text=question.trim();if(!text||busy)return;Busy(true);ErrorText('');
    try{
      let topic:Topic|null=null,method='Consulta básica · guía y cálculos',answer='';
      if(restricted(text))answer='Puedo explicar el monitoreo, pero no dar dosis, diagnosticar ni decidir si un medicamento es apto para usar. Consulta al profesional responsable del producto.';
      else{
        if(status==='ready'){
          const result=await classify(text);
          if(result.score>=0.55&&result.margin>=0.035){topic=result.topic;method='IA semántica local · guía y cálculos'}
        }
        if(!topic)topic=basicTopic(text);
        if(topic){const snapshot=await getSnapshot();answer=answerTopic(topic,snapshot,source,text)}else answer=outside;
      }
      Messages(m=>[...m.slice(-19),{question:text,answer,method}]);Q('');
    }catch(e:any){ErrorText(e.message||'No se pudieron consultar los datos. No se generó una respuesta con datos antiguos.')}finally{Busy(false)}
  }
  return <section className="panel assistant freeassistant">
    <div className="aihead"><span className="icon purple"><Sparkles/></span><div><h2>Asistente MEDI TRACK</h2><p>Sin saldo, sin claves, sin API de pago</p></div><span className="tag">GRATUITO</span></div>
    <p>Pregúntame por los sensores, las lecturas, Telegram y el funcionamiento del proyecto. Uso respuestas de una guía y cálculos de tus registros.</p>
    <div className="localai"><strong>{status==='ready'?'IA semántica activada':status==='loading'?'Activando IA en tu dispositivo…':'Consultas básicas listas · IA opcional'}</strong>
      <p>La IA reconoce distintas formas de preguntar; no es un chat de propósito general. Se ejecuta en tu navegador. La primera activación descarga archivos del modelo desde Hugging Face y del motor de ejecución; puede tardar y consumir datos móviles. Tus preguntas y lecturas no se envían a un proveedor de IA.</p>
      <div role="status">{progress}</div>
      {status!=='ready'&&status!=='loading'&&<button className="button primary" onClick={activate}>Activar IA gratuita en este dispositivo</button>}
      {status==='loading'&&<button className="button" onClick={()=>{stop();Status('idle');Progress('Descarga detenida. Puedes continuar con consultas básicas.')}}>Cancelar descarga</button>}
      {status==='ready'&&<button className="button" disabled={busy} onClick={()=>{stop();Status('idle');Progress('IA desactivada; consultas básicas disponibles.')}}>Usar solo consultas básicas</button>}
    </div>
    <p className="aisource">Consulta las lecturas reales del ESP32.</p>
    <div className="actions">{['Resume las últimas lecturas','¿Hubo temperaturas fuera del rango?','¿Qué movimientos se registraron?','¿Cómo recibo alertas en Telegram?'].map(q=><button className="button" key={q} disabled={busy} onClick={()=>Q(q)}>{q}</button>)}</div>
    <div className="conversation" aria-live="polite">{messages.map((m,i)=><article key={i}><div className="userquestion">{m.question}</div><div className="answer"><small>{m.method}</small><p>{m.answer}</p></div></article>)}</div>
    {error&&<div className="banner danger" role="alert">{error}</div>}
    <form onSubmit={ask}><label htmlFor="freequestion">Tu pregunta</label><textarea id="freequestion" maxLength={500} value={question} onChange={e=>Q(e.target.value)} placeholder="¿Qué pasó con la temperatura de mi caja?" required/><button className="button primary" disabled={busy||!question.trim()}><Send size={16}/>{busy?'Consultando…':'Preguntar gratis'}</button></form>
    <small>No determina si un medicamento es apto para usar. No cambia configuraciones ni envía mensajes. Las respuestas consultan los registros disponibles, no necesariamente todo el histórico.</small>
    <p className="muted">Modelo: <a href="https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2" target="_blank" rel="noreferrer">MiniLM multilingüe</a> · Reconocimiento semántico con Transformers.js. Las consultas básicas usan reglas, sin IA.</p>
  </section>
}
