import {createServer} from "node:http";
import {readFile,mkdir,readdir,open,rename} from "node:fs/promises";
import {resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID,randomBytes,timingSafeEqual} from "node:crypto";
import {homedir} from "node:os";
import {spawn} from "node:child_process";
import {contract,review} from "./review.mjs";
import {models,localCall} from "./local.mjs";
const assets=dirname(fileURLToPath(import.meta.url));
const idPattern=/^[0-9a-f-]{36}$/;
export async function studio({root=join(homedir(),".wildcrew","studio"),port=18808,provider={models,call:localCall}}={}){
 await mkdir(root,{recursive:true,mode:0o700});
 const key=randomBytes(32).toString("hex"),active=new Set();
 let origin;
 const send=(res,status,value,type="application/json; charset=utf-8")=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});res.end(type.startsWith("application/json")?JSON.stringify(value):value)};
 async function body(req){let raw="";for await(const c of req){raw+=c;if(Buffer.byteLength(raw)>24000)throw Error("Request too large")}return JSON.parse(raw)}
 async function json(path){return JSON.parse(await readFile(path,"utf8"))}
 async function atomic(path,value){const temp=path+"."+randomUUID(),f=await open(temp,"wx",0o600);try{await f.writeFile(JSON.stringify(value,null,2));await f.sync()}finally{await f.close()}await rename(temp,path)}
 function start(id,input){if(active.size)throw Error("A mission is already running; wait for its result");active.add(id);
  const dir=join(root,id);
  review(input,dir,provider.call).catch(async e=>{try{await atomic(join(dir,"error.json"),{message:String(e.message).slice(0,300)})}catch{}}).finally(()=>active.delete(id));
 }
 async function status(id){
  const dir=join(root,id),spec=await json(join(dir,"input.json"));
  const read=async p=>{try{return await json(join(dir,p))}catch(e){if(e.code==="ENOENT")return null;throw e}};
  const [initial,repair,report,error]=await Promise.all(["initial/mission.json","repair/mission.json","report.json","error.json"].map(read));
  return {id,objective:spec.objective,model:spec.model,roles:spec.roles,active:active.has(id),initial,repair,report,error};
 }
 const server=createServer(async(req,res)=>{
 try{
  if(req.headers.host!==new URL(origin).host)return send(res,403,{error:"Invalid host"});
  const url=new URL(req.url,origin),p=url.pathname;
  if(req.method==="GET"&&["/","/app.js","/style.css"].includes(p)){
   const file=p==="/"?"index.html":p.slice(1),type=file.endsWith(".html")?"text/html; charset=utf-8":file.endsWith(".js")?"text/javascript; charset=utf-8":"text/css; charset=utf-8";
   let content=await readFile(join(assets,file),"utf8");if(p==="/")content=content.replace("SESSION_TOKEN_PLACEHOLDER",key);
   return send(res,200,content,type);
  }
  const actual=Buffer.from(String(req.headers["x-wildcrew-session"]??"")),expected=Buffer.from(key);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(res,403,{error:"Session required"});
  if(req.method!=="GET"&&req.headers.origin!==origin)return send(res,403,{error:"Invalid origin"});
  if(req.method==="GET"&&p==="/api/models")return send(res,200,{models:await provider.models()});
  if(req.method==="GET"&&p==="/api/missions"){const ids=(await readdir(root)).filter(x=>idPattern.test(x));const list=[];for(const id of ids.slice(-100)){try{const s=await status(id);list.push({id,objective:s.objective,model:s.model,status:s.report?.status??(s.active?"running":"interrupted")})}catch{}}return send(res,200,list)}
  if(req.method==="POST"&&p==="/api/missions"){if(active.size)return send(res,409,{error:"A mission is already running"});const input=contract(await body(req));if(!(await provider.models()).some(m=>m.name===input.model))throw Error("Local model unavailable");if(active.size)return send(res,409,{error:"A mission is already running"});const id=randomUUID(),dir=join(root,id);await mkdir(dir,{mode:0o700});await atomic(join(dir,"input.json"),input);start(id,input);return send(res,202,{id})}
  const match=p.match(/^\/api\/missions\/([^/]+)(\/resume)?$/);
  if(match&&idPattern.test(match[1])){
   const id=match[1];
   if(req.method==="GET"&&!match[2])return send(res,200,await status(id));
   if(req.method==="POST"&&match[2]){if(active.size)return send(res,409,{error:"A mission is already running"});const input=await json(join(root,id,"input.json"));start(id,input);return send(res,202,{id})}
  }
  return send(res,404,{error:"Not found"});
 }catch(e){send(res,400,{error:String(e.message).slice(0,300)})}
 });
 await new Promise((ok,fail)=>{server.once("error",fail);server.listen(port,"127.0.0.1",ok)});
 origin="http://127.0.0.1:"+server.address().port;return {server,origin,key};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {origin}=await studio({port:Number(process.env.WILDCREW_STUDIO_PORT??18808)});console.log("WildCrew Studio: "+origin+"\nOpen in your browser. Ctrl+C stops Studio; completed receipts remain on disk.");
 if(process.argv.includes("--open")){const command=process.platform==="darwin"?"open":process.platform==="linux"?"xdg-open":null;if(command){const child=spawn(command,[origin],{stdio:"ignore",detached:true});child.on("error",()=>console.log("Open "+origin+" manually."));child.unref()}}
}
