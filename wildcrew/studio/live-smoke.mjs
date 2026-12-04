// Real local model smoke, intentionally not a fixture. Never uploads private input.
import {studio} from "./server.mjs";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
const model=process.argv[2];if(!model)throw Error("Usage: node live-smoke.mjs EXACT_LOCAL_MODEL [receipt.json]");
const root=await mkdtemp(join(tmpdir(),"wc-live-")),s=await studio({root,port:0});
const headers={"x-wildcrew-session":s.key,origin:s.origin,"content-type":"application/json"};
const call=async(path,body)=>{const r=await fetch(s.origin+path,{method:body?"POST":"GET",headers,...(body?{body:JSON.stringify(body)}:{})});const p=await r.json();if(!r.ok)throw Error(p.error??"HTTP "+r.status);return p};
const started=Date.now();let receipt={model,started:new Date().toISOString(),status:"failed"};
try{
 const {models}=await call("/api/models");if(!models.some(m=>m.name===model))throw Error("Model not installed");
 const {id}=await call("/api/missions",{model,objective:"Extract the exact stated deadline and budget.",source:"The delivery deadline is Friday. The approved budget is 500 dollars. The owner is the project team.",roles:["research","editor"],concurrency:2});
 let state;
 for(let i=0;i<420;i++){state=await call("/api/missions/"+id);if(state.report||!state.active)break;await new Promise(r=>setTimeout(r,1000))}
 receipt={...receipt,wallMs:Date.now()-started,report:state?.report??null,taskStates:state?.initial?.tasks??null,status:state?.report?.status??"incomplete"};
 if(receipt.status!=="quotes_verified"||!receipt.report.workers.every(w=>Number.isInteger(w.usage?.completionTokens)&&w.usage.completionTokens>0))throw Error("Live inference or quote acceptance incomplete");
 console.log(JSON.stringify({status:receipt.status,wallMs:receipt.wallMs,model,workers:receipt.report.workers},null,2));
}catch(e){receipt.error=e.message;process.exitCode=1;console.error(e.message)}
finally{if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(receipt,null,2));await new Promise(r=>s.server.close(r));await rm(root,{recursive:true,force:true})}
