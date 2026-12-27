import { ghHeaders, repo } from "./auth.mjs";

const post = /^src\/content\/blog\/(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-]+\.md$/u;
const image = /^public\/images\/upload-[a-f0-9-]{36}\.(?:png|jpg|gif|webp)$/;
const video = /^public\/videos\/upload-[a-f0-9-]{36}\.(?:mp4|webm)$/;
const sha = /^[a-f0-9]{40}$/;
function check(value, status=400) {
  if (!value) throw new Response("요청을 확인하세요.", {status});
}

// All paths and branches are constrained here, even for an authenticated owner.
export async function api(request, token, call) {
  const {pathname,searchParams} = new URL(request.url);
  const root="https://api.github.com/repos/"+repo+"/";
  async function github(path, data, method=data?"POST":"GET") {
    const res=await call(root+path,{
      method,redirect:"manual",headers:{...ghHeaders(token),"Content-Type":"application/json"},
      body:data ? JSON.stringify(data) : undefined,
    });
    if(!res.ok) throw new Response("GitHub 저장소 접근 또는 변경 이력을 확인하세요.",{status:res.status});
    return res.json();
  }
  const head = async () => (await github("git/ref/heads/main")).object.sha;
  const content = async (path,ref) => {
    const item=await github("contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+ref);
    check(item.encoding==="base64",413);
    return new TextDecoder().decode(Uint8Array.from(atob(item.content), c => c.charCodeAt(0)));
  };
  async function snapshot(ref) {
    const tree=await github("git/trees/"+ref+"?recursive=1");
    check(!tree.truncated,413);
    return tree;
  }
  if(request.method==="GET" && pathname==="/api/state") {
    const ref=await head();
    const [tree,topics]=await Promise.all([snapshot(ref),content("src/topics.json",ref)]);
    const posts=tree.tree.filter(f=>f.type==="blob" && post.test(f.path)).map(f=>f.path);
    return Response.json({head:ref,topics:JSON.parse(topics),posts});
  }
  if(request.method==="GET" && pathname==="/api/post") {
    const path=searchParams.get("path"), ref=searchParams.get("head");
    check(post.test(path) && sha.test(ref));
    return Response.json({text:await content(path,ref)});
  }
  check(request.method==="POST",405);
  const length=Number(request.headers.get("content-length"));
  if(pathname==="/api/blob") {
    // Forward large base64 uploads as a stream, without buffering them in Worker memory.
    check(length>0 && length<71*1024*1024,413);
    const res=await call(root+"git/blobs",{method:"POST",headers:{...ghHeaders(token),"Content-Type":"application/json"},body:request.body,redirect:"manual"});
    check(res.ok,res.status);
    return Response.json({sha:(await res.json()).sha});
  }
  check(pathname==="/api/save",404);
  check(length>0 && length<=1024*1024,413);
  const {expected,files,mode}=await request.json();
  check(sha.test(expected) && Array.isArray(files) && files.length>0 && files.length<=64);
  check(["create","edit","delete","topics"].includes(mode));
  const current=await head();
  if(current!==expected) throw new Response("다른 변경이 있습니다. 임시저장 후 새로고침하세요.",{status:409});
  const tree=await snapshot(current);
  const paths=new Set(tree.tree.map(f=>f.path));
  const seen=new Set();
  let postCount=0;
  const entries=files.map(({path,content,blob})=>{
    check(typeof path==="string" && !seen.has(path));
    seen.add(path);
    const entry={path,type:"blob",mode:"100644"};
    if(post.test(path)){
      postCount++;
      check(mode==="create" ? !paths.has(path) : paths.has(path),409);
      if(mode==="delete") return {...entry,sha:null};
      check(typeof content==="string" && content.startsWith("---"));
    } else if(path==="src/topics.json"){
      check(typeof content==="string" && Array.isArray(JSON.parse(content)));
    } else {
      check((image.test(path) || video.test(path)) && !paths.has(path) && sha.test(blob));
      return {...entry,sha:blob};
    }
    return {...entry,content};
  });
  check(postCount===(mode==="topics"?0:1));
  if(mode==="topics") check(files.length===1 && seen.has("src/topics.json"));
  if(mode==="delete") check(files.length===1);
  const next=await github("git/trees",{base_tree:tree.sha,tree:entries});
  const commit=await github("git/commits",{message:"Blog editor: "+mode,tree:next.sha,parents:[current]});
  await github("git/refs/heads/main",{sha:commit.sha,force:false},"PATCH");
  return Response.json({head:commit.sha});
}
