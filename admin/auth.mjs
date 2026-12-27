// No browser-visible GitHub token. The two encrypted cookies cannot be interchanged.
export const owner = 66527909;
export const repo = "kwon-s-w/kwon-s-w.github.io";
const flow = "__Host-notes-flow", session = "__Host-notes-session";
const encode = value => new TextEncoder().encode(value);
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));
function base64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/, "");
}
function bytes(s) {
  return Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")), c => c.charCodeAt(0));
}
const key = env => crypto.subtle.importKey("raw", bytes(env.SESSION_KEY), "AES-GCM", false, ["encrypt","decrypt"]);
const cookie = (name, value, ttl) => name+"="+value+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age="+ttl;

async function seal(env, name, data, ttl) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = encode(JSON.stringify({ ...data, expires: Date.now()+ttl*1000 }));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encode(name) }, await key(env), raw);
  return cookie(name, base64(iv)+"."+base64(new Uint8Array(cipher)), ttl);
}
async function read(request, env, name) {
  const token = request.headers.get("cookie")?.split(/;\s*/).find(s => s.startsWith(name+"="));
  if (!token || token.length > 4096) return;
  try {
    const [iv, cipher] = token.slice(name.length+1).split(".");
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv), additionalData: encode(name) }, await key(env), bytes(cipher));
    const data = JSON.parse(new TextDecoder().decode(raw));
    if (data.expires > Date.now()) return data;
  } catch { return; }
}
export function redirect(url, ...cookies) {
  const headers = new Headers({ Location: url });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status:303, headers });
}
export function logout() {
  return redirect("https://kwon-s-w.github.io/", cookie(session,"",0), cookie(flow,"",0));
}
export async function sessionToken(request, env) {
  const data = await read(request,env,session);
  return data?.id === owner && data?.origin === new URL(request.url).origin ? data.token : null;
}
export async function login(origin,env) {
  const state=random(), verifier=random();
  const digest = await crypto.subtle.digest("SHA-256",encode(verifier));
  const params = new URLSearchParams({
    client_id:env.GH_CLIENT_ID, redirect_uri:origin+"/callback", state,
    code_challenge:base64(new Uint8Array(digest)), code_challenge_method:"S256", login:"kwon-s-w",
  });
  return redirect("https://github.com/login/oauth/authorize?"+params, await seal(env,flow,{origin,state,verifier},600));
}
export function ghHeaders(token) {
  return { "User-Agent":"kwon-s-w-notes", Accept:"application/vnd.github+json", Authorization:"Bearer "+token };
}
export async function isOwner(token,call) {
  const res = await call("https://api.github.com/user",{headers:ghHeaders(token),redirect:"manual"});
  return res.ok && (await res.json()).id === owner;
}
export async function callback(request,env,call) {
  const {origin,searchParams} = new URL(request.url);
  const data=await read(request,env,flow);
  const code=searchParams.get("code");
  const clear=cookie(flow,"",0);
  const fail = () => redirect("/denied",clear,cookie(session,"",0));
  if (!code || !data || origin!==data.origin || data.state!==searchParams.get("state")) return fail();
  const res = await call("https://github.com/login/oauth/access_token",{
    method:"POST", redirect:"manual", headers:{ "User-Agent":"kwon-s-w-notes", Accept:"application/json" },
    body: new URLSearchParams({client_id:env.GH_CLIENT_ID,client_secret:env.GH_CLIENT_SECRET,
      redirect_uri:origin+"/callback",code,code_verifier:data.verifier}),
  });
  if(!res.ok) return fail();
  const {access_token:token,expires_in}=await res.json();
  if(!token || !(await isOwner(token,call))) return fail();
  return redirect("/admin/",clear,await seal(env,session,{token,id:owner,origin},Math.min(7200,expires_in || 7200)));
}
