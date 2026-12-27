import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {assistant} from "./ai.mjs";
import {handle} from "./worker.mjs";

const env={SESSION_KEY:"test", GH_CLIENT_ID:"test", GH_CLIENT_SECRET:"test"};
const host="https://notes.test";
function req(route,data){
  const body=JSON.stringify(data);
  return new Request(host+"/api/ai/"+route,data?{
    method:"POST",body,headers:{origin:host,"content-type":"application/json","content-length":String(Buffer.byteLength(body))}
  }:{});
}
function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("./meter.sql",import.meta.url),"utf8"));
  const invocations=[];
  // Exercise the same conditional insert and SQL as D1 against in-memory SQLite.
  const METER={
    prepare(sql){
      const indexes=[...sql.matchAll(/\?(\d+)/g)].map(m=>Number(m[1])-1);
      const stmt=db.prepare(sql.replace(/\?\d+/g,"?"));
      return {bind(...args){
        const params=indexes.length?indexes.map(i=>args[i]):args;
        return {first:()=>stmt.get(...params),run:()=>({meta:stmt.run(...params)})};
      }};
    },
    batch:arr=>arr.map(q=>q.run()),
  };
  const bindings={METER,OPENAI_API_KEY:"test",ANTHROPIC_API_KEY:"test",
    AI:{run:async model=>{
      invocations.push(model);
      return {response:"draft",usage:{prompt_tokens:100,completion_tokens:200}};
    }}
  };
  const call=async(url,opts)=>{
    invocations.push(url);
    assert.equal(opts.redirect,"manual");
    const gpt=url.startsWith("https://api.openai.com/");
    return Response.json({usage:{input_tokens:100,output_tokens:200},
      ...(gpt?{output:[{content:[{type:"output_text",text:"draft"}]}]}:{content:[{type:"text",text:"draft"}]})});
  };
  async function run(route,data,remote=call){
    return assistant(req(route,data),bindings,remote,"/api/ai/"+route);
  }
  const read=async()=> (await (await run("usage")).json()).rows;
  return {run,read,invocations,bindings};
}
const draft=provider=>({id:crypto.randomUUID(),provider,task:"draft",instruction:"글 작성",source:"테스트",topics:""});
async function approved(run,provider){
  const data=draft(provider);
  const {hold,model}=await (await run("quote",data)).json();
  return {...data,confirm:provider,limit:hold,model};
}
test("AI routes require the owner session",async()=>{
  for(const route of ["usage","budgets","generate","quote"])
    assert.equal((await handle(req(route,route==="usage"?undefined:{}),env)).status,401);
});
test("no paid fallback, duplicate charge or hidden additional request",async()=>{
  const {run,read,bindings,invocations}=fixture();
  const data=draft("cloudflare");
  assert.equal((await run("generate",data)).status,200);
  assert.equal((await run("generate",data)).status,409);
  assert.equal((await run("generate",draft("unknown"))).status,400);
  const row=(await read())[0];
  assert.equal(row.input,100);
  assert.equal(row.total,44);
  assert.equal(row.held,0);
  bindings.AI.run=async()=>{throw Error("quota");};
  assert.equal((await run("generate",draft("cloudflare"))).status,502);
  assert.ok((await read())[0].held>0);
  assert.equal(invocations.length,1);
});
test("paid requests need key, explicit matching confirmation and budget",async()=>{
  const {run,read,bindings,invocations}=fixture();
  const data=await approved(run,"openai");
  assert.equal((await run("generate",data)).status,409);
  assert.equal((await run("budgets",{openai:-1,claude:0})).status,400);
  await run("budgets",{openai:100,claude:200});
  assert.equal((await run("generate",draft("openai"))).status,403);
  assert.equal((await run("generate",{...data,confirm:"claude"})).status,403);
  assert.equal((await run("generate",data)).status,200);
  const claude=await approved(run,"claude");
  assert.equal((await run("generate",claude)).status,200);
  assert.deepEqual(invocations,["https://api.openai.com/v1/responses","https://api.anthropic.com/v1/messages"]);
  assert.deepEqual((await read()).map(r=>r.total),[0,360,1100]);
  delete bindings.OPENAI_API_KEY;
  assert.equal((await run("generate",data)).status,503);
});
test("concurrent requests cannot both reserve the same budget",async()=>{
  const {run,read}=fixture();
  const data=await approved(run,"claude");
  await run("budgets",{openai:0,claude:Math.ceil(data.limit/10000)});
  let finish;
  const wait=new Promise(resolve=>{finish=resolve;});
  const pending=run("generate",data,()=>wait);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await run("generate",{...data,id:crypto.randomUUID()})).status,409);
  finish(new Response(null,{status:429}));
  assert.equal((await pending).status,502);
  assert.equal((await read())[2].total,0);
});
