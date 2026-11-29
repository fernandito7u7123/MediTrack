import {env,pipeline} from '@huggingface/transformers';
import {topics} from '../lib/assistant-knowledge';

env.allowLocalModels=false;
env.backends.onnx.wasm!.numThreads=1;
let extractor:any;
let vectors:{id:string;vector:number[]}[]=[];
let loading:Promise<void>|undefined;
async function load(){
  extractor=await pipeline('feature-extraction','Xenova/paraphrase-multilingual-MiniLM-L12-v2',{
    dtype:'q8',device:'wasm',progress_callback:(p:any)=>{
      if(p.status==='progress')postMessage({type:'progress',text:'Descargando modelo: '+Math.round(p.progress||0)+' % · '+(p.file||'')});
    }
  });
  const examples=topics.flatMap(t=>t.examples.map(text=>({id:t.id,text})));
  for(let i=0;i<examples.length;i+=4){
    postMessage({type:'progress',text:'Preparando temas de MEDI TRACK: '+Math.round(i/examples.length*100)+' %'});
    const part=examples.slice(i,i+4);
    const output=await extractor(part.map(x=>x.text),{pooling:'mean',normalize:true});
    const values=output.tolist() as number[][];
    part.forEach((x,j)=>vectors.push({id:x.id,vector:values[j]}));
  }
}
self.onmessage=async(event:MessageEvent)=>{
  const {type,id,text}=event.data;
  try{
    if(type==='load'){
      loading??=load();await loading;postMessage({type:'ready'});
    }else if(type==='classify'){
      if(!extractor||!vectors.length)throw Error('Modelo no disponible');
      const output=await extractor(text,{pooling:'mean',normalize:true});
      const v=output.tolist()[0] as number[];
      const scores=new Map<string,number>();
      for(const row of vectors){const score=row.vector.reduce((sum,n,i)=>sum+n*v[i],0);scores.set(row.id,Math.max(scores.get(row.id)??-1,score))}
      const rank=[...scores.entries()].sort((a,b)=>b[1]-a[1]);
      postMessage({type:'result',id,topic:rank[0][0],score:rank[0][1],margin:rank[0][1]-rank[1][1]});
    }
  }catch{postMessage({type:'error',id,text:'No se pudo cargar o ejecutar el modelo. Puedes usar las consultas básicas sin descargarlo.'})}
};
