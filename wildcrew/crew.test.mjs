import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {run,validate} from "./crew.mjs";
const spec={objective:"Analyze a sample",concurrency:2,tasks:[{id:"one",agent:"research",instruction:"Find facts"},{id:"two",agent:"review",instruction:"Check facts"}]};
test("reject duplicate task IDs",()=>assert.throws(()=>validate({...spec,tasks:[spec.tasks[0],spec.tasks[0]]})));
test("bounded collection and no duplicate dispatch",async()=>{const dir=await mkdtemp(join(tmpdir(),"wildcrew-"));let active=0,peak=0,count=0;try{const call=async()=>{count++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,20));active--;return {answer:"fixture"}};const a=await run(spec,dir,call);assert.equal(a.status,"results_collected");assert.equal(peak,2);assert.equal((await run(spec,dir,call)).id,a.id);assert.equal(count,2)}finally{await rm(dir,{recursive:true,force:true})}});
test("uncertain effect is not replayed",async()=>{const dir=await mkdtemp(join(tmpdir(),"wildcrew-"));let count=0;try{const call=async()=>{count++;throw Error("timeout")};assert.equal((await run(spec,dir,call)).status,"needs_reconciliation");await run(spec,dir,call);assert.equal(count,2)}finally{await rm(dir,{recursive:true,force:true})}});

test("dead-owner lock recovery preserves uncertain effects",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"wildcrew-"));
 try{
  await run(spec,dir,async()=>({answer:"fixture"}));
  const s=JSON.parse(await readFile(join(dir,"mission.json"),"utf8"));
  s.tasks.one.status="inflight";s.tasks.two.status="pending";
  await writeFile(join(dir,"mission.json"),JSON.stringify(s));
  await writeFile(join(dir,"run.lock"),JSON.stringify({pid:2147483647}));
  let count=0;const r=await run(spec,dir,async()=>{count++;return {answer:"new result"}});
  assert.equal(count,1);assert.equal(r.tasks.one.status,"uncertain");assert.equal(r.tasks.two.status,"collected");
 }finally{await rm(dir,{recursive:true,force:true})}
});
