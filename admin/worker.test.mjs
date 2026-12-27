import {test} from "node:test";
import assert from "node:assert/strict";
import {handle} from "./worker.mjs";
import {owner} from "./auth.mjs";

const env={GH_CLIENT_ID:"test-client",GH_CLIENT_SECRET:"test-only",SESSION_KEY:Buffer.alloc(32,7).toString("base64url"),ASSETS:{fetch:async()=>new Response("private editor")}};
const origin="https://notes.test";
const get=(path,headers={})=>new Request(origin+path,{headers});
const post=(path,body,cookie,source=origin)=>{
  const text=JSON.stringify(body);
  return new Request(origin+path,{method:"POST",body:text,headers:{cookie,origin:source,"content-type":"application/json","content-length":String(Buffer.byteLength(text))}});
};
const hash="1".repeat(40);
const path="src/content/blog/test/notes/article.md";
const mock=(id=owner)=>async (url,opts)=>{
  // Workers with the configured compatibility date require manual redirects.
  assert.equal(opts.redirect,"manual");
  const api=new URL(url).pathname;
  if(api==="/login/oauth/access_token")return Response.json({access_token:"fake-access"});
  assert.equal(opts.headers.Authorization,"Bearer fake-access");
  if(api==="/user")return Response.json({id});
  if(api.endsWith("/git/ref/heads/main"))return Response.json({object:{sha:hash}});
  if(api.includes("/git/trees/"))return Response.json({sha:hash,tree:[]});
  if(api.endsWith("/git/refs/heads/main"))assert.equal(JSON.parse(opts.body).force,false);
  return Response.json({sha:hash});
};
async function sign(id=owner,bad=false){
  const start=await handle(get("/admin/"),env,mock(id));
  const login=new URL(start.headers.get("location"));
  assert.equal(login.hostname,"github.com");
  assert.equal(login.searchParams.get("code_challenge_method"),"S256");
  const state=bad?"invalid":login.searchParams.get("state");
  const cookie=start.headers.get("set-cookie").split(";")[0];
  return handle(get("/callback?code=demo&state="+state,{cookie}),env,mock(id));
}
test("fail closed before setup and protect the editor and assets",async()=>{
  assert.equal((await handle(get("/admin/"),{})).status,503);
  for(const p of ["/_astro/editor.js","/api/state"])assert.equal((await handle(get(p),env)).status,401);
  assert.equal((await handle(get("/admin/index.html"),env)).status,404);
});
test("wrong account and invalid state denied",async()=>{
  for(const r of [await sign(1),await sign(owner,true)])assert.equal(r.headers.get("location"),"/denied");
});
test("owner cookie is protected, mutations are scoped and require same origin",async()=>{
  const login=await sign();
  assert.equal(login.headers.get("location"),"/admin/");
  const session=login.headers.getSetCookie().find(h=>h.startsWith("__Host-notes-session="));
  assert.match(session,/HttpOnly/);
  assert(!session.includes("fake-access"));
  const cookie=session.split(";")[0];
  const run=req=>handle(req,env,mock());
  const page=await run(get("/admin/",{cookie}));
  assert.equal(await page.text(),"private editor");
  assert.match(page.headers.get("cache-control"),/no-store/);
  assert.equal(page.headers.get("referrer-policy"),"same-origin");
  assert.ok(page.headers.get("content-security-policy").includes("form-action 'self' https://kwon-s-w.github.io"));
  assert.equal(login.headers.get("referrer-policy"),"no-referrer");
  assert.equal((await handle(get("/api/state",{cookie}),env,mock(1))).status,401);
  assert.equal((await run(get("/api/state",{cookie:cookie+"123"}))).status,401);
  const payload={mode:"create",expected:hash,files:[{path,content:"---\ntitle: Test\n---\n"}]};
  assert.equal((await run(post("/api/save",payload,cookie,"https://foreign.test"))).status,403);
  assert.equal((await run(post("/api/save",payload,cookie))).status,200);
  assert.equal((await run(post("/api/save",{...payload,expected:"2".repeat(40)},cookie))).status,409);
  payload.files[0].path="src/pages/index.astro";
  assert.equal((await run(post("/api/save",payload,cookie))).status,400);
  const bye=await run(post("/logout",{},cookie));
  assert.match(bye.headers.get("set-cookie"),/Max-Age=0/);
  assert.equal(bye.headers.get("location"),"https://kwon-s-w.github.io/");
  assert.equal((await run(post("/logout",{},cookie,"https://foreign.test"))).status,403);
});
