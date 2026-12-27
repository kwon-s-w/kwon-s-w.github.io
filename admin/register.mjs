// One-time loopback setup. Never print or write the manifest exchange or OAuth secrets to disk.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { owner } from "./auth.mjs";
const origin="https://engineering-notes-66527909.kwon-notes-66527909.workers.dev";
const callback="http://127.0.0.1:18463";
const state=randomBytes(32).toString("hex");
const manifest={
  name:"Kwon Notes 66527909",
  url:"https://kwon-s-w.github.io/",
  redirect_url:callback+"/finish",callback_urls:[origin+"/callback"],
  public:false,hook_attributes:{active:false,url:origin+"/webhook"},default_permissions:{contents:"write"},
  description:"Personal editor for kwon-s-w/kwon-s-w.github.io"
};
let busy=false;
function installSecrets(config){
  return new Promise((resolve,reject)=>{
    const cli=spawn(process.execPath,["node_modules/wrangler/bin/wrangler.js","secret","bulk","--config","admin/wrangler.jsonc"],{
      env:{...process.env,WRANGLER_LOG:"error",WRANGLER_SEND_METRICS:"false"},stdio:["pipe","ignore","ignore"],windowsHide:true,
    });
    cli.on("error",reject);
    cli.on("exit",code=>code===0?resolve():reject(new Error("Worker secret upload failed")));
    cli.stdin.on("error",reject);
    cli.stdin.end(JSON.stringify(config));
  });
}
const server=createServer(async(req,res)=>{
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; form-action https://github.com");
  const page=html=>res.end('<meta charset="utf-8"><title>Engineering Notes</title><h1>Engineering Notes</h1>'+html);
  if(req.headers.host!=="127.0.0.1:18463" || req.method!=="GET"){res.writeHead(400);res.end();return;}
  const url=new URL(req.url,callback);
  if(url.pathname==="/"){
    return page('<p>GitHub 계정이 kwon-s-w인지 확인해 주세요. 개인 블로그 편집용 비공개 앱을 만듭니다.</p>'+
      '<form method="post" action="https://github.com/settings/apps/new?state='+state+'">'+
      '<input type="hidden" name="manifest" value="'+JSON.stringify(manifest).replaceAll('"','&quot;')+'">'+
      '<button>GitHub에서 비공개 앱 만들기</button></form>');
  }
  const code=url.searchParams.get("code");
  if(url.pathname!=="/finish"||busy||!code||state!==url.searchParams.get("state")){
    res.writeHead(404);res.end();return;
  }
  busy=true;
  try{
    const response=await fetch("https://api.github.com/app-manifests/"+encodeURIComponent(code)+"/conversions",{
      method:"POST",headers:{Accept:"application/vnd.github+json","User-Agent":"kwon-notes-setup"},redirect:"error",
    });
    if(!response.ok)throw Error("Manifest exchange failed");
    const app=await response.json();
    if(app.owner?.id!==owner || !app.client_id || !app.client_secret || !/^[\w-]+$/.test(app.slug))throw Error("Unexpected GitHub account or manifest");
    await installSecrets({GH_CLIENT_ID:app.client_id,GH_CLIENT_SECRET:app.client_secret,SESSION_KEY:randomBytes(32).toString("base64url")});
    const link="https://github.com/apps/"+app.slug+"/installations/new";
    console.log("Owner verified, Worker secrets installed. Install for one repository:",link);
    page('<p>아래 링크에서 Only select repositories → kwon-s-w.github.io 한 개만 선택한 뒤 Install을 누르세요.</p><p><a target="_blank" rel="noreferrer" href="'+link+'">블로그 저장소에만 앱 설치</a></p><p>설치 후 <a href="'+origin+'/admin/">글 관리 로그인</a></p>');
  } catch(error) {
    console.error("Registration failed:",error.message?.startsWith("Unexpected")?"Choose kwon-s-w":error.message?.startsWith("Worker")?"Check Wrangler authentication":"Check GitHub manifest exchange");
    page("등록에 실패했습니다. 계정과 연결 상태를 확인하세요.");
    process.exitCode=1;
  } finally {
    server.close();
  }
});
if (![manifest.url,manifest.hook_attributes.url,...manifest.callback_urls].every(url=>new URL(url).protocol==="https:"))throw Error("Missing URL");
console.log("GitHub app URLs",manifest.url,manifest.hook_attributes.url,manifest.callback_urls[0]);
server.listen(18463,"127.0.0.1",()=>console.log("Ready:",callback));
setTimeout(()=>server.close(),1800000).unref();
