export type Files = Map<string, string | File>;

export type Action = "create" | "edit" | "delete" | "topics";

export async function request<T>(route: string, body?: object): Promise<T> {
  const res = await fetch("/api/"+route,{
    method:body ? "POST" : "GET",
    headers:body ? {"Content-Type":"application/json"} : {},
    body:body ? JSON.stringify(body) : undefined,
    cache:"no-store",redirect:"error",
  });
  if(res.status===401) throw Error("로그인이 만료되었습니다. 임시저장 후 다시 로그인하세요.");
  if(res.status===409 || res.status===422) throw Error("저장소가 변경됐습니다. 임시저장 후 새로고침하세요.");
  if(!res.ok) throw Error("저장소에 접근할 수 없습니다. 앱 설치와 권한을 확인하세요. ("+res.status+")");
  return res.json();
}

export async function saveRemote(expected:string, changes:Files, mode:Action) {
  const files=[];
  for (const [path,value] of changes) {
    if (typeof value === "string") { files.push({path,content:value}); continue; }
    const content = await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(",")[1]);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(value);
    });
    const {sha}=await request<{sha:string}>("blob",{content,encoding:"base64"});
    files.push({path,blob:sha});
  }
  const result=await request<{head:string}>("save",{expected,files,mode});
  return result.head;
}
