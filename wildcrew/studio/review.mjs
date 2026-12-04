// One narrow useful workflow built on the existing durable crew client.
import {run} from "../crew.mjs";
import {mkdir,readFile,open,rename} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID,createHash} from "node:crypto";
const hash=s=>createHash("sha256").update(s).digest("hex");
export const roles={research:"Identify key factual claims.",review:"Identify ambiguities or missing evidence.",risk:"Identify explicit risks or constraints.",editor:"Identify actionable requirements."};
export function contract(x){
 if(!x||typeof x.objective!=="string"||!x.objective.trim()||x.objective.length>500||typeof x.source!=="string"||x.source.length<20||Buffer.byteLength(x.source)>8000)throw Error("Provide an objective (1–500 characters) and source (20 characters, max 8 KB UTF-8)");
 if(typeof x.model!=="string"||!x.model||x.model.length>250||!Number.isInteger(x.concurrency)||x.concurrency<1||x.concurrency>4||!Array.isArray(x.roles)||x.roles.length<1||x.roles.length>4||new Set(x.roles).size!==x.roles.length||x.roles.some(r=>!Object.hasOwn(roles,r)))throw Error("Invalid model, roles or concurrency");
 return {objective:x.objective,source:x.source,model:x.model,roles:x.roles,concurrency:x.concurrency};
}
export function verify(answer,source){
 let v;try{v=JSON.parse(answer)}catch{return {ok:false,reason:"Malformed JSON"}}
 if(!v||!Array.isArray(v.findings)||v.findings.length<1||v.findings.length>3)return {ok:false,reason:"Invalid findings schema"};
 for(const f of v.findings){if(!f||typeof f.quote!=="string"||f.quote.trim().length<8||f.quote.length>500||typeof f.finding!=="string"||!f.finding.trim()||f.finding.length>700||!source.includes(f.quote))return {ok:false,reason:"Missing or non-matching source quote"}}
 return {ok:true,findings:v.findings.map(({quote,finding})=>({quote,finding,offset:source.indexOf(quote)}))};
}
async function store(path,data){
 const tmp=path+"."+randomUUID(),f=await open(tmp,"wx",0o600);try{await f.writeFile(JSON.stringify(data,null,2));await f.sync()}finally{await f.close()}await rename(tmp,path);const d=await open(join(path,".."),"r");try{await d.sync()}finally{await d.close()}
}
export async function review(input,dir,call){
 const x=contract(input);await mkdir(dir,{recursive:true,mode:0o700});
 const resultPath=join(dir,"report.json"),fingerprint=hash(JSON.stringify(x));
 try{const old=JSON.parse(await readFile(resultPath,"utf8"));if(old.fingerprint!==fingerprint)throw Error("Review input mismatch");return old}catch(e){if(e.code!=="ENOENT")throw e}
 const spec={objective:x.objective,concurrency:x.concurrency,tasks:x.roles.map(r=>({id:r,agent:r,instruction:roles[r]}))};
 const prompt=(p,repair="")=>p+"\n"+repair+"\nReturn JSON {\"findings\":[{\"quote\":\"exact source excerpt\",\"finding\":\"analysis\"}]}. One to three findings. Source data follows:\n"+JSON.stringify(x.source);
 const first=await run(spec,join(dir,"initial"),args=>call(x.model,prompt(args.prompt)));
 const failed=x.roles.filter(r=>first.tasks[r].status==="collected"&&!verify(first.tasks[r].result.answer,x.source).ok);
 let repaired=null;
 if(failed.length){
  const retry={...spec,tasks:spec.tasks.filter(t=>failed.includes(t.id))};
  repaired=await run(retry,join(dir,"repair"),args=>call(x.model,prompt(args.prompt,"Previous output failed deterministic quote/schema verification. Copy exact text from the source.")));
 }
 const findings=[],workers=[];
 for(const r of x.roles){
  const t=repaired?.tasks[r]??first.tasks[r];
  const check=t.status==="collected"?verify(t.result.answer,x.source):{ok:false,reason:t.status};
  workers.push({role:r,status:check.ok?"quotes_verified":t.status==="collected"?"invalid_output":t.status,repairAttempted:failed.includes(r),usage:t.result?.usage??null,reason:check.reason??null});
  if(check.ok)findings.push(...check.findings.map(f=>({...f,role:r})));
 }
 const report={schema:1,fingerprint,sourceHash:hash(x.source),model:x.model,objective:x.objective,workers,findings,status:workers.every(w=>w.status==="quotes_verified")?"quotes_verified":"partial",verification:"Exact quote presence and schema only; conclusions require human review.",completed:new Date().toISOString()};
 await store(resultPath,report);return report;
}
