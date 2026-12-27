import { login, callback, logout, sessionToken, isOwner, redirect } from "./auth.mjs";
import { assistant } from "./ai.mjs";
import { api } from "./api.mjs";

const blog="https://kwon-s-w.github.io";
function secure(res, request) {
  const out=new Response(res.body,res);
  out.headers.set("Cache-Control","private, no-store");
  out.headers.set("X-Content-Type-Options","nosniff");
  out.headers.set("X-Frame-Options","DENY");
  // A same-origin form POST needs its Origin for the logout check.
  const editor = new URL(request.url).pathname === "/admin/" && res.ok;
  out.headers.set("Referrer-Policy",editor ? "same-origin" : "no-referrer");
  out.headers.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: "+blog+"; media-src 'self' blob: "+blog+"; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' "+blog);
  return out;
}
async function route(request,env,call) {
  const {pathname:path,origin} = new URL(request.url);
  if(!env.SESSION_KEY || !env.GH_CLIENT_SECRET || !env.GH_CLIENT_ID) return new Response("인증 설정 전입니다.",{status:503});
  if(request.method==="POST") {
    if(request.headers.get("origin")!==origin) return new Response(null,{status:403});
    if(path==="/logout") return logout();
    if(!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415});
  } else if(request.method!=="GET") return new Response(null,{status:405});
  if(path==="/login") return login(origin,env);
  if(path==="/callback") return callback(request,env,call);
  if(path==="/denied") return new Response("kwon-s-w 계정의 GitHub 인증이 필요합니다. 블로그에서 다시 로그인하세요.",{status:403,headers:{"Content-Type":"text/plain; charset=utf-8"}});
  const token=await sessionToken(request,env);
  if(path.startsWith("/api/")){
    if(!token || !(await isOwner(token,call))) return new Response("로그인이 만료되었습니다.",{status:401});
    if(path.startsWith("/api/ai/")) return assistant(request,env,call,path);
    return api(request,token,call);
  }
  if(path==="/" || path==="/admin") return redirect("/admin/");
  if(path==="/admin/"){
    if(!token || !(await isOwner(token,call))) return login(origin,env);
  } else if(path.startsWith("/_astro/")) {
    if(!token) return new Response(null,{status:401});
  } else return new Response(null,{status:404});
  return env.ASSETS.fetch(request);
}

export async function handle(request,env,call=fetch) {
  try { return secure(await route(request,env,call),request); }
  catch (error) {
    return secure(error instanceof Response ? error : new Response("요청에 실패했습니다. 잠시 후 다시 시도하세요.",{status:502}),request);
  }
}
export default { fetch(request,env) { return handle(request,env); } };
