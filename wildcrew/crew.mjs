// Standalone local Gateway client; upstream owns agents, tools and model routing.
import {mkdir,readFile,rename,open,unlink} from "node:fs/promises";
import {resolve,join} from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const digest=x=>createHash("sha256").update(x).digest("hex");
export function validate(spec){
 if(!spec||typeof spec.objective!=="string"||!spec.objective.trim()||spec.objective.length>4000)throw Error("objective required, max 4000 characters");
 if(!Array.isArray(spec.tasks)||spec.tasks.length<1||spec.tasks.length>8)throw Error("1–8 tasks required");
 const ids=new Set();
 for(const t of spec.tasks){
  if(!/^[a-z][a-z0-9-]{0,39}$/.test(t.id)||ids.has(t.id)||!/^[a-z][a-z0-9-]{0,39}$/.test(t.agent)||typeof t.instruction!=="string"||!t.instruction.trim()||t.instruction.length>3000)throw Error("invalid task");
  ids.add(t.id);
 }
 if(!Number.isInteger(spec.concurrency)||spec.concurrency<1||spec.concurrency>8)throw Error("concurrency must be 1–8");
 return spec;
}
export async function gatewayCall({port,token,agent,session,prompt,model}){
 if(!token||!Number.isInteger(port)||port<1||port>65535||!/^[a-z][a-z0-9-]{0,39}$/.test(agent)||typeof model!=="string"||!model.startsWith("ollama/")||/cloud/i.test(model))throw Error("explicit local model and gateway auth required");
 const r=await fetch("http://127.0.0.1:"+port+"/v1/chat/completions",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{authorization:"Bearer "+token,"content-type":"application/json","x-openclaw-session-key":session,"x-openclaw-model":model},body:JSON.stringify({model:"openclaw/"+agent,messages:[{role:"user",content:prompt}],stream:false})});
 if(!r.ok)throw Error("gateway HTTP "+r.status);
 const p=await r.json(),answer=p.choices?.[0]?.message?.content;
 if(typeof answer!=="string"||!answer.trim()||answer.length>64000)throw Error("invalid result");
 return {answer,responseId:p.id??null,usage:p.usage??null};
}
// A live process retains exclusive ownership; stale PID-marked locks can be
// reconciled on restart. Ambiguous legacy locks require explicit inspection.
async function acquireLock(lock){
 const claim=async()=>{const fd=await open(lock,"wx",0o600);try{await fd.writeFile(JSON.stringify({pid:process.pid}));await fd.sync();return fd}catch(e){await fd.close();await unlink(lock);throw e}};
 try{return await claim()}catch(e){if(e.code!=="EEXIST")throw e}
 const guard=lock+".recover",gate=await open(guard,"wx",0o600);
 try{
  let record;
  try{record=JSON.parse(await readFile(lock,"utf8"))}catch(e){if(e.code==="ENOENT")return await claim();throw Error("Unmarked lock requires manual reconciliation")}
  if(!Number.isSafeInteger(record.pid)||record.pid<1)throw Error("Invalid lock owner");
  try{process.kill(record.pid,0);throw Error("Mission still owned by a live process")}catch(e){if(e.code!=="ESRCH")throw e}
  // The stale owner is absent; recovery contenders share the guard.
  await unlink(lock);return await claim();
 }finally{await gate.close();await unlink(guard)}
}
export async function run(spec,dir,call){
 validate(spec);await mkdir(dir,{recursive:true,mode:0o700});
 const lock=join(dir,"run.lock"),fd=await acquireLock(lock);
 const path=join(dir,"mission.json"),fingerprint=digest(JSON.stringify(spec));
 let state;
 async function save(){const tmp=join(dir,".state-"+randomUUID()),f=await open(tmp,"wx",0o600);try{await f.writeFile(JSON.stringify(state,null,2));await f.sync()}finally{await f.close()}await rename(tmp,path);const d=await open(dir,"r");try{await d.sync()}finally{await d.close()}}
 try{
  try{state=JSON.parse(await readFile(path,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e;state={id:randomUUID(),fingerprint,status:"running",tasks:Object.fromEntries(spec.tasks.map(t=>[t.id,{status:"pending"}]))};await save()}
  if(state.fingerprint!==fingerprint)throw Error("mission specification mismatch");
  for(const r of Object.values(state.tasks))if(r.status==="inflight")r.status="uncertain";
  await save();
  let queue=Promise.resolve();
  const persist=fn=>{const next=queue.then(async()=>{fn();await save()});queue=next;return next};
  const pending=spec.tasks.filter(t=>state.tasks[t.id].status==="pending");
  let cursor=0;
  async function worker(){
   while(cursor<pending.length){const t=pending[cursor++],r=state.tasks[t.id],session="agent:"+t.agent+":wildcrew-"+state.id+"-"+t.id;
    await persist(()=>{r.status="inflight";r.session=session;r.started=new Date().toISOString()});
    let result;
    try{result=await call({agent:t.agent,session,prompt:"Objective: "+spec.objective+"\nTask: "+t.instruction+"\nReturn concise evidence and limitations."})}
    catch(e){await persist(()=>{r.status="uncertain";r.error=String(e.message).slice(0,300)});continue}
    await persist(()=>{r.status="collected";r.result=result;r.digest=digest(JSON.stringify(result));r.finished=new Date().toISOString()});
   }
  }
  const settled=await Promise.allSettled(Array.from({length:Math.min(spec.concurrency,pending.length)},worker));
  if(settled.some(x=>x.status==="rejected"))throw Error("durable state write failed");
  state.status=Object.values(state.tasks).every(t=>t.status==="collected")?"results_collected":"needs_reconciliation";
  await save();return state;
 }finally{await fd.close();await unlink(lock)}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [specPath,dir]=process.argv.slice(2);if(!specPath||!dir)throw Error("Usage: node crew.mjs mission.json state-directory");
 const spec=JSON.parse(await readFile(specPath,"utf8"));
 const state=await run(spec,resolve(dir),args=>gatewayCall({...args,port:Number(process.env.WILDCREW_PORT??30728),token:process.env.WILDCREW_GATEWAY_TOKEN,model:process.env.WILDCREW_MODEL}));
 console.log(JSON.stringify({id:state.id,status:state.status,tasks:Object.fromEntries(Object.entries(state.tasks).map(([k,v])=>[k,v.status]))}));
 if(state.status!=="results_collected")process.exitCode=1;
}
