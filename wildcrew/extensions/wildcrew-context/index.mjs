import {buildMemorySystemPromptAddition,delegateCompactionToRuntime} from "openclaw/plugin-sdk/core";
import {mkdir,open,link,readFile,unlink} from "node:fs/promises";
import {resolve,isAbsolute} from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {boundedHistory} from "./bounded.mjs";
const digest=s=>createHash("sha256").update(s).digest("hex");
async function commitReceipt(agentDir,{advancementKey,sessionId,messages}){
  if(typeof agentDir!=="string"||!isAbsolute(agentDir)||!advancementKey||!sessionId)throw Error("missing host-scoped receipt identity");
  const dir=resolve(agentDir,"wildcrew-context-receipts");await mkdir(dir,{recursive:true,mode:0o700});
  const path=resolve(dir,digest(advancementKey)+".json"),tmp=resolve(dir,"."+randomUUID()+".tmp");
  const payload=JSON.stringify({schema:1,session:digest(sessionId),turn:digest(advancementKey),content:digest(JSON.stringify(messages))});
  try{
    const f=await open(tmp,"wx",0o600);try{await f.writeFile(payload);await f.sync()}finally{await f.close()}
    let status="committed";
    try{await link(tmp,path)}catch(e){if(e.code!=="EEXIST")throw e;if(await readFile(path,"utf8")!==payload)throw Error("advancement key conflict");status="duplicate"}
    const parent=await open(dir,"r");try{await parent.sync()}finally{await parent.close()}
    return {status};
  }finally{await unlink(tmp).catch(e=>{if(e.code!=="ENOENT")throw e})}
}
export default function register(api){
  api.registerContextEngine("wildcrew-context",ctx=>({
    info:{id:"wildcrew-context",name:"WildCrew bounded context",version:"0.1.0",ownsCompaction:false,
      acceptedHostParams:["sessionKey","runtimeContext","runtimeSettings","sessionTarget","abortSignal"],
      transcriptSemantics:{currentTurnFence:"before-current-turn-entry-v1",turnAdvancementIdempotency:"atomic-idempotent-v1"}},
    async ingest(){return {ingested:false}},
    async assemble({messages,tokenBudget,sessionKey,availableTools,citationsMode}){
      return {...boundedHistory(messages,tokenBudget),systemPromptAddition:buildMemorySystemPromptAddition({availableTools:availableTools??new Set(),citationsMode,agentSessionKey:sessionKey})};
    },
    async compact(params){return delegateCompactionToRuntime(params)},
    async commitTurn(params){return commitReceipt(ctx.agentDir,params)}
  }));
}
