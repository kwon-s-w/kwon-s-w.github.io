type Provider = "cloudflare"|"openai"|"claude";
type Row = {
  provider:Provider; model:string; ready:boolean; period:string; calls:number;
  input:number; output:number; total:number; held:number; budget:number;
};
type Usage = {rows:Row[]};
type Result = {text:string; amount:number; input:number; output:number; tracked:boolean; truncated:boolean};
type Topics = {id:string;name:string;children:{id:string;name:string}[]}[];
const labels = {cloudflare:"Cloudflare AI", openai:"OpenAI", claude:"Claude"};
const byId = <T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById("ai-"+id) as T;
const button = (id:string)=>byId<HTMLButtonElement>(id);
const format = (p:Provider,n:number)=>p==="cloudflare" ? n.toLocaleString()+" Neurons" :
  "$"+(n/1e6).toFixed(6).replace(/(\.\d\d)0+$/,"$1");
const message = (e:unknown)=>e instanceof Error?e.message:"요청을 처리할 수 없습니다.";

async function api<T>(route:string,data?:object):Promise<T>{
  const res=await fetch("/api/ai/"+route,{method:data?"POST":"GET",cache:"no-store",redirect:"error",
    headers:data?{"Content-Type":"application/json"}:{},body:data?JSON.stringify(data):undefined});
  if(res.status===401)throw Error("로그인이 만료되었습니다. 글을 임시저장한 후 다시 로그인하세요.");
  const value=await res.json().catch(()=>null);
  if(!res.ok||!value)throw Error(value?.error??"AI 서비스에 연결할 수 없습니다. 잠시 후 사용량을 확인하세요.");
  return value;
}

async function extract(file:File) {
  if(file.size>15*1024*1024)throw Error("파일당 최대 크기는 15MB입니다.");
  if(/\.(md|txt|markdown)$/i.test(file.name)){
    if(file.size>250000)throw Error("텍스트 파일은 250KB 이하로 나눠 주세요.");
    return file.text();
  }
  if(!/\.pdf$/i.test(file.name))throw Error("PDF, MD, TXT 파일을 선택하세요.");
  const pdf=await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useWorkerFetch:false});
  try{
    const doc=await task.promise;
    if(doc.numPages>150)throw Error("PDF를 150페이지 이하로 나눠 주세요.");
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i);
      const content=await page.getTextContent();
      pages.push(content.items.map(item=>"str" in item?item.str+(item.hasEOL?"\n":" "):"").join(""));
      page.cleanup();
    }
    if(!pages.join("").trim())throw Error("읽을 수 있는 텍스트가 없습니다. 스캔본은 텍스트로 변환한 후 추가하세요.");
    return pages.join("\n\n");
  }finally{await task.destroy();}
}

function parse(text:string){
  const match=text.trim().match(/^TITLE:[ \t]*(.*)\r?\nDESCRIPTION:[ \t]*(.*)\r?\nTAGS:[ \t]*(.*)\r?\nTOPIC:[ \t]*([^\r\n]*)(?:\r?\n|$)([\s\S]*)/i);
  if(!match)return {body:text.trim(),meta:null};
  return {body:match[5].trim(),meta:{title:match[1].trim(),description:match[2].trim(),tags:match[3].trim(),topic:match[4].trim()}};
}

export function mountAssistant(topics:Topics, selectTopic:(group:string,sub:string)=>void) {
  const provider=byId<HTMLSelectElement>("provider");
  provider.value="cloudflare";
  const selected=()=>provider.value as Provider;
  const task=byId<HTMLSelectElement>("task");
  const prompt=byId<HTMLTextAreaElement>("prompt"), source=byId<HTMLTextAreaElement>("source");
  const include=byId<HTMLInputElement>("current"), picker=byId<HTMLInputElement>("file");
  const output=byId<HTMLTextAreaElement>("text"), note=byId("message");
  const limits=byId<HTMLFormElement>("limits"), settings=byId("settings-msg");
  const form=document.querySelector<HTMLFormElement>("#editor")!;
  const field=(key:string)=>form.elements.namedItem(key) as HTMLInputElement;
  const post=()=>field("title").value+"\n"+field("body").value;
  const budget=(p:string)=>limits.elements.namedItem(p) as HTMLInputElement;
  let rows:Row[]=[], busy=false;
  function sync(){
    const p=selected(),row=rows.find(r=>r.provider===p);
    const reason=!row?"설정을 확인 중입니다.":!row.ready?"연결되지 않았습니다. 관리자 서버의 키와 설정을 확인하세요.":
      !row.budget?"사용량 및 예산 관리에서 월 예산을 설정하세요.":row.total>=row.budget?"현재 한도를 모두 사용했습니다.":"";
    byId("model").textContent=(row?row.model+" · ":"")+(reason || (p==="cloudflare"?"일일 무료 한도 내 사용":"요청할 때마다 비용 확인이 필요합니다."));
    button("run").disabled=busy||!!reason;
    for(const control of [provider,task,prompt,include,source,button("file-button"),button("clear")])control.disabled=busy;
    button("run").textContent=busy?"처리 중…":labels[p]+"로 실행";
  }
  function paint(data:Usage,reset=false){
    rows=data.rows;
    let total=0;
    for(const row of rows){
      const {provider:p,budget:cap,total:used,held}=row;
      if(p!=="cloudflare"){
        total+=used-held;
        if(reset)budget(p).value=(cap/1e6).toFixed(2);
      }
      const box=document.getElementById("meter-"+p)!;
      box.querySelector(".connection")!.textContent=row.ready?(cap?"연결됨":"예산 미설정"):"미연결";
      box.querySelector("progress")!.value=cap?Math.min(1,used/cap):0;
      box.querySelector("b")!.textContent=format(p,used)+" / "+format(p,cap);
      box.querySelector("small")!.textContent=row.period+" · "+row.calls+"회 · 입력 "+row.input.toLocaleString()+" / 출력 "+row.output.toLocaleString()+" 토큰"+(held?" · 확인 중 "+format(p,held):"");
    }
    byId("total").textContent="이번 달 유료 예상액 "+format("openai",total);
    button("set").disabled=false;
    sync();
  }
  async function reload(reset=false){
    try {paint(await api<Usage>("usage"),reset);}
    catch(e){rows=[];sync();button("set").disabled=true;byId("total").textContent=message(e);}
  }
  limits.onsubmit=async event=>{
    event.preventDefault();
    const cents=(p:string)=>Math.round(budget(p).valueAsNumber*100);
    button("set").disabled=true;
    try {
      paint(await api<Usage>("budgets",{openai:cents("openai"),claude:cents("claude")}),true);
      settings.textContent="월 예산을 저장했습니다.";
    }catch(e){settings.textContent=message(e);}
    finally{button("set").disabled=false;}
  };
  provider.onchange=sync;
  button("reload").onclick=()=>{settings.textContent="";void reload(true);};
  button("file-button").onclick=()=>picker.click();
  picker.onchange=async()=>{
    busy=true;sync();
    try{
      for(const file of Array.from(picker.files??[])){
        note.textContent="자료를 읽는 중…";
        const text=await extract(file);
        source.value+=(source.value?"\n\n":"")+text.trim();
        byId("source-wrap").hidden=false;
      }
      note.textContent="참고 자료의 내용을 확인하고 필요한 부분만 남겨 주세요.";
    }catch(e){note.textContent=message(e);}
    finally{picker.value="";busy=false;sync();}
  };

  button("clear").onclick=()=>{
    if(!confirm("AI 요청 내용, 참고 자료와 제안을 지울까요? 편집기 내용은 유지됩니다."))return;
    prompt.value=source.value=output.value=note.textContent="";
    byId("source-wrap").hidden=byId("result").hidden=true;
    include.checked=false;provider.value="cloudflare";sync();
  };
  button("run").onclick=async()=>{
    const p=selected(),row=rows.find(r=>r.provider===p);
    if(busy||!row)return;
    const data={
      id:crypto.randomUUID(),provider:p,task:task.value,instruction:prompt.value.trim(),
      topics:topics.flatMap(t=>t.children.map(c=>t.id+"/"+c.id+" ("+t.name+" / "+c.name+")")).join("\n"),
      source:[source.value,include.checked?post():""].join("\n").trim()
    };
    if(!data.instruction&&!data.source){note.textContent="요청을 입력하거나 자료를 선택하세요.";return;}
    busy=true;sync();note.textContent="한도 확인 중…";
    try{
      const {model,hold}=await api<{model:string;hold:number}>("quote",data);
      const paid=p!=="cloudflare";
      if(hold>row.budget-row.total)throw Error("이번 요청에 필요한 여유 한도는 "+format(p,hold)+"입니다. 분량을 줄이거나 사용량을 확인하세요.");
      if(paid&&!confirm(labels[p]+" · "+model+"\n이번 요청의 예상 상한 "+format(p,hold)+"\n남은 월 예산 "+format(p,row.budget-row.total)+"\n선택한 자료를 보내고 유료 API를 한 번 호출할까요?")){
        note.textContent="취소했습니다. AI를 호출하지 않았습니다.";return;
      }
      note.textContent=labels[p]+"에서 작성 중…";
      const res=await api<Result>("generate",paid?{...data,confirm:p,limit:hold,model}:data);
      output.value=res.text;
      const proposal=parse(res.text);
      byId("result").hidden=false;
      button("meta").disabled=!proposal.meta;
      button("body").disabled=button("append").disabled=!proposal.body || data.task==="metadata";
      note.textContent=labels[p]+" · "+(res.tracked?"입력 "+res.input+" / 출력 "+res.output+" 토큰 · 예상 ":"사용량 확인 중 · 임시 차감 ")+format(p,res.amount)
        +(res.truncated?"\n응답 길이 한도에 도달했습니다. 완성 여부를 확인하세요.":"");
    }catch(e){note.textContent=message(e);}
    finally{provider.value="cloudflare";await reload();busy=false;sync();}
  };
  function apply(mode:"body"|"append"|"meta"){
    const {body,meta}=parse(output.value);
    if(busy||!output.value||document.getElementById("studio")!.inert)return;
    if(mode==="meta"&&meta){
      if(!confirm("현재 글의 제목, 설명, 태그와 일치하는 분류를 변경할까요?"))return;
      for(const key of ["title","description","tags"] as const)if(meta[key])field(key).value=meta[key];
      const [group,category]=meta.topic.split("/");
      if(topics.find(t=>t.id===group)?.children.some(c=>c.id===category))selectTopic(group,category);
      else note.textContent="추천 분류가 없어 기존 분류를 유지했습니다.";
    }else if(body){
      if(mode==="body"&&field("body").value&&!confirm("현재 본문을 AI 제안으로 교체할까요?"))return;
      field("body").value=mode==="append"&&field("body").value?field("body").value+"\n\n"+body:body;
    }
    form.dispatchEvent(new Event("input",{bubbles:true}));
    form.scrollIntoView({block:"start"});
  }
  button("body").onclick=()=>apply("body");
  button("append").onclick=()=>apply("append");
  button("meta").onclick=()=>apply("meta");
  void reload(true);
}
