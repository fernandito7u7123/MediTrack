// Receives credentials through hidden stdin, never command arguments or a file.
const mode=process.argv[2]||'health';
if(!['setup','health'].includes(mode))throw Error('Modo inválido');
process.stdin.setRawMode?.(true);process.stdin.setEncoding('utf8');process.stdin.resume();
process.stdout.write('Preparado para configuración privada por stdin (entrada oculta).\n');
let input='';
process.stdin.on('data',async chunk=>{
 input+=chunk;if(!/[\r\n]/.test(input))return;
 process.stdin.pause();process.stdin.removeAllListeners('data');
 try{
  const config=JSON.parse(input.trim());input='';
  const r=await fetch('https://meditrack-trujillo.aminramos17.chatgpt.site/api/telegram/'+mode,{method:'POST',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+config.service,Authorization:'Bearer '+config.setup},body:'{}',redirect:'manual',signal:AbortSignal.timeout(45000)});
  const data=await r.json();console.log(JSON.stringify({status:r.status,...data}));
  process.exit(r.ok?0:1);
 }catch{console.log('No se confirmó la configuración del bot.');process.exit(1);}
});
