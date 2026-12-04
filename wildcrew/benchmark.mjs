// Node 22+. No cloud, pulls, daemon restarts or config changes.
import {performance} from "node:perf_hooks";
import {writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import os from "node:os";
const model=process.argv[2],max=Number(process.argv[3]??1);
if(!model||![1,2,4,8].includes(max)||/cloud|https?:/i.test(model))throw Error("Usage: node benchmark.mjs EXACT_LOCAL_MODEL 1|2|4|8");
const url="http://127.0.0.1:11434";
async function call(path,body){
 const r=await fetch(url+path,{method:body?"POST":"GET",...(body?{headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(180000)});
 if(!r.ok)throw Error("Ollama HTTP "+r.status);return r;
}
const tags=await (await call("/api/tags")).json();
if(!tags.models?.some(m=>m.name===model&&m.size>0&&!m.remote_host&&!m.remote_model))throw Error("Exact local model not present");
async function resident(){const r=await (await call("/api/ps")).json();return (r.models??[]).map(({name,size,size_vram,context_length})=>({name,size,size_vram,context_length}))}
function host(){
 const read=(cmd,args=[])=>{try{return execFileSync(cmd,args,{encoding:"utf8",timeout:2000}).trim()}catch{return null}};
 const darwin=process.platform==="darwin";
 const processes=darwin?read("/bin/ps",["-axo","pid,rss,comm"]):null;
 const ollamaProcesses=processes?.split("\n").slice(1).map(line=>line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/)).filter(m=>m&&/(?:^|\/)(ollama|ollama runner|ollama_llama_server)(?:$|\s)/i.test(m[3])).map(m=>({pid:Number(m[1]),rssBytes:Number(m[2])*1024,command:m[3]}))??null;
 return {platform:process.platform,arch:process.arch,cpus:os.cpus().length,totalMemory:os.totalmem(),freeMemory:os.freemem(),vm:darwin?read("/usr/bin/vm_stat"):null,swap:darwin?read("/usr/sbin/sysctl",["vm.swapusage"]):null,memoryPressure:darwin?read("/usr/bin/memory_pressure",["-Q"]):null,ollamaProcesses, gpuUtilizationPercent:null,gpuMeasurementNote:"Ollama size_vram is residency, not GPU utilization; no privileged sampler invoked"};
}
const initial=await resident();if(initial.some(m=>m.name!==model))throw Error("Other model resident; aborted without unloading");
const opts={num_ctx:4096,num_predict:192,temperature:0};
async function generation(i){
 const start=performance.now(),times=[];let last;
 try{
  const r=await call("/api/chat",{model,stream:true,think:false,keep_alive:"10m",options:opts,messages:[{role:"user",content:"Write 40 numbered distinct short sentences about deterministic software testing. Begin immediately. Request "+i}]});
  const reader=r.body.pipeThrough(new TextDecoderStream()).getReader();let pending="";
  while(true){const {done,value}=await reader.read();if(done)break;pending+=value;let p;while((p=pending.indexOf("\n"))>=0){const line=pending.slice(0,p);pending=pending.slice(p+1);if(!line.trim())continue;const e=JSON.parse(line);if(e.error)throw Error("stream error");if(e.message?.content)times.push(performance.now());if(e.done)last=e}}
  if(pending.trim()){const e=JSON.parse(pending);if(e.done)last=e}
  if(!last||!times.length||!Number.isInteger(last.eval_count))throw Error("no measured generation");
  return {ok:true,start,end:performance.now(),first:times[0],last:times.at(-1),chunks:times.length,tokens:last.eval_count,promptTokens:last.prompt_eval_count,evalDurationNs:last.eval_duration,ttftMs:times[0]-start,tokensPerSecond:last.eval_duration>0?last.eval_count/(last.eval_duration/1e9):null,outputChunkTimesMs:times.map(t=>Math.round((t-start)*1000)/1000)};
 }catch(e){return {ok:false,start,end:performance.now(),error:e.name+":"+e.message}}
}
async function toolProbe(i){
 try{
  const p=await (await call("/api/chat",{model,stream:false,think:false,keep_alive:"10m",options:{...opts,num_predict:128},messages:[{role:"user",content:"Call record_check exactly once with integer value "+i+". Do not answer in prose."}],tools:[{type:"function",function:{name:"record_check",description:"Record integer check",parameters:{type:"object",properties:{value:{type:"integer"}},required:["value"],additionalProperties:false}}}]})).json();
  const calls=p.message?.tool_calls??[],f=calls[0]?.function;
  return {ok:calls.length===1&&f?.name==="record_check"&&f.arguments?.value===i&&Object.keys(f.arguments).length===1};
 }catch(e){return {ok:false,error:e.name}}
}
function overlap(rows){const edges=rows.filter(x=>x.ok&&x.last>x.first).flatMap(x=>[[x.first,1],[x.last,-1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let n=0,peak=0;for(const [,d] of edges){n+=d;peak=Math.max(peak,n)}return peak}
const report={schema:2,overlapInterpretation:"Overlapping streamed output intervals are application-level evidence, not proof of simultaneous GPU kernels or independent model computation.",model,max,options:opts,initial,started:new Date().toISOString(),stages:[]},path="wildcrew-inference-"+Date.now()+".json";
for(const n of [1,2,4,8].filter(x=>x<=max)){
 const before=host(),start=performance.now(),rows=await Promise.all(Array.from({length:n},(_,i)=>generation(i))),wallMs=performance.now()-start;
 const tools=await Promise.all(Array.from({length:n},(_,i)=>toolProbe(i+1)));
 const stage={requested:n,rows,wallMs,peakOverlappingOutputIntervals:overlap(rows),aggregateTokensPerSecond:rows.reduce((s,r)=>s+(r.tokens??0),0)/(wallMs/1000),toolAccuracy:tools.filter(x=>x.ok).length/n,tools,before,after:host(),resident:await resident()};
 report.stages.push(stage);await writeFile(path,JSON.stringify(report,null,2),{mode:0o600});
 console.log(JSON.stringify({requested:n,peakOverlappingOutputIntervals:stage.peakOverlappingOutputIntervals,aggregateTokensPerSecond:stage.aggregateTokensPerSecond,toolAccuracy:stage.toolAccuracy,wallMs}));
 if(rows.some(r=>!r.ok)||tools.some(r=>!r.ok)||(n>1&&stage.peakOverlappingOutputIntervals<n)||stage.resident.some(m=>m.name!==model)||stage.after.freeMemory<4*1024**3)break;
}
console.log("Evidence: "+path);
