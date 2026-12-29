import { mountAssistant } from "./assistant";
import { topicManager } from "./topic-manager";
import { branches,resolveTopic,type Topic } from "../lib/topics";
import { prepareMedia } from "./media";
const topics:Topic[]=[];
import { request, saveRemote, type Files, type Action } from "./publish";
import { parse } from "yaml";
import MarkdownIt from "markdown-it";
import { renderMermaid } from "./mermaid";

const form = document.querySelector<HTMLFormElement>("#editor")!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const body = form.querySelector("textarea")!;
const status = document.querySelector<HTMLOutputElement>("#message")!;
const draft = field("draft");
const preview = document.querySelector<HTMLDetailsElement>("details:has(#preview)")!;
const pane = document.querySelector<HTMLElement>("#preview")!;
const newFile = document.querySelector<HTMLAnchorElement>("#new-file")!;
const storageKey = "engineering-notes:local-draft";
const names = ["slug", "title", "pubDate", "tags", "description", "body"];
const studio = document.querySelector<HTMLElement>("#studio")!;
type Entry = { slug:string, topic?:string, path:string };
type Snapshot = {head:string,topics:typeof topics,posts:string[]};
let inventory: Entry[] = [];
let editing: Entry | undefined;
let original: Record<string,unknown> = {};
const postList = document.querySelector<HTMLElement>("#posts")!;
const newPost = document.querySelector<HTMLButtonElement>("#new-post")!;
function editMode(entry?:Entry) {
  editing=entry;
  field("slug").readOnly=!!entry;
  newPost.hidden=!entry;
  document.querySelector("#editor-heading")!.textContent=entry ? "글 수정" : "새 글 작성";
  form.querySelector("button[value=publish]")!.textContent=entry ? "변경사항 발행 ↗" : "발행하기 ↗";
}
function renderPosts() {
  postList.replaceChildren();
  for (const entry of inventory) {
    const row=document.createElement("div");
    const edit=document.createElement("button");
    edit.textContent=entry.path.slice("src/content/blog/".length)+" · 수정";
    edit.onclick=async()=>{
      if((body.value || field("title").value) && !confirm("현재 입력을 교체하고 선택한 글을 열까요?"))return;
      studio.inert=true;
      try {
        const params=new URLSearchParams({path:entry.path,head:studio.dataset.head!});
        const {text}=await request<{text:string}>("post?"+params);
        const parts=text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]*)$/);
        if(!parts) throw Error("원본 형식을 확인하세요.");
        const meta=parse(parts[1]);
        const branch=resolveTopic(branches(topics),meta.topic||entry.topic,meta.category);
        discardAttachments();
        original=meta;
        editMode(entry);
        for (const name of ["title","description","pubDate"]) field(name).value=String(meta[name]??"").slice(0,name==="pubDate"?10:undefined);
        field("slug").value=meta.slug || entry.slug;
        field("tags").value=(meta.tags || []).join(", ");
        draft.checked=!!meta.draft;
        body.value=parts[2].replace(/^\r?\n/,"");
        manager.select(branch?.key??"");
        refresh();
        status.textContent=branch?"수정 중입니다. 저장하면 기존 파일이 갱신됩니다.":"발행 전에 분류를 선택하세요.";
        studio.scrollIntoView();
      }catch(error){status.textContent=String(error);}
      finally{studio.inert=false;}
    };
    const remove=document.createElement("button");
    remove.textContent="삭제";
    remove.onclick=async()=>{
      if(manager.dirty){status.textContent="분류 변경을 먼저 저장하세요.";return;}
      if(!confirm(entry.path+" 글을 저장소에서 삭제하고 블로그에 반영할까요?"))return;
      if(await send(new Map([[entry.path,""]]),status,"delete")){
        inventory=inventory.filter(p=>p.path!==entry.path);
        if(editing===entry)resetPost();
        renderPosts();
      }
    };
    row.append(edit,remove);
    postList.append(row);
  }
}
function discardAttachments(){
  for(const file of attachments.values()) URL.revokeObjectURL(file.url);
  attachments.clear();
  mediaStatus.textContent="";
}
function resetPost(){
  original={};
  form.reset();
  discardAttachments();
  editMode();
  manager.select();
  field("pubDate").value=today();
  refresh();
}
newPost.onclick=()=>{if(confirm("현재 입력을 비우고 새 글을 작성할까요?"))resetPost();};
const topicStatus = document.querySelector<HTMLOutputElement>("#topic-status")!;
const manager=topicManager(topics,async key=>{
  // The frontmatter takes precedence over the physical folder after recategorizing.
  const rows=branches(topics);
  for(const entry of inventory){
    const params=new URLSearchParams({path:entry.path,head:studio.dataset.head!});
    const {text}=await request<{text:string}>("post?"+params);
    const parts=text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if(!parts)throw Error("글 분류 확인 실패");
    const data=parse(parts[1]);
    if(resolveTopic(rows,data.topic||entry.topic,data.category)?.key===key)return true;
  }
  return false;
});
const attachments = new Map<string,{file:File,url:string}>();
function insert(text:string) {
  body.setRangeText(text,body.selectionStart,body.selectionEnd,"end");
  body.focus();
  refresh();
}
const picker = document.querySelector<HTMLInputElement>("#files")!;
const mediaStatus = document.querySelector<HTMLOutputElement>("#media-status")!;
async function attach(files: File[]) {
  if (!files.length) return;
  const results: string[] = [];
  form.inert = true;
  try {
    for (const original of files) {
      mediaStatus.textContent = original.name + " 처리 중…";
      try {
        const { file, path, video, summary } = await prepareMedia(original);
        attachments.set(path, {file, url: URL.createObjectURL(file)});
        insert(video ? videoTag(path) : "\n![이미지 설명](" + path + ")\n");
        results.push(summary);
      } catch (error) {
        results.push(original.name + " · " + (error instanceof Error ? error.message : "첨부 실패"));
      }
    }
  } finally {
    form.inert = false;
    mediaStatus.textContent = results.join("\n");
    body.focus();
  }
}
function videoTag(path:string) { return '\n\n<video controls preload="metadata" src="'+path+'"></video>\n\n'; }
document.querySelector("#attach")!.addEventListener("click",()=>picker.click());
picker.onchange = () => { if (picker.files) void attach(Array.from(picker.files)); picker.value = ""; };
body.onpaste = event => {
  if (event.clipboardData?.files.length) { event.preventDefault(); void attach(Array.from(event.clipboardData.files)); }
};
document.querySelector("#video")!.addEventListener("click",()=>{
  const input = prompt("YouTube 또는 HTTPS MP4·WebM 주소");
  if (!input) return;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:") throw Error();
    if (/\.(mp4|webm)$/i.test(url.pathname)) return insert(videoTag(url.href.replaceAll("&","&amp;")));
    const host = url.hostname.replace(/^(www|m)\./,"");
    const id = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" ?
      url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1] : "";
    if (!id || !/^[\w-]{11}$/.test(id)) throw Error();
    insert('\n\n<iframe title="YouTube 영상" loading="lazy" src="https://www.youtube-nocookie.com/embed/'+id+'" allowfullscreen></iframe>\n\n');
  } catch { alert("영상 주소를 확인하세요."); }
});
const markdown = new MarkdownIt({ html: false });
const defaultImage = markdown.renderer.rules.image!;
// Keep previewing a private draft from contacting remote image hosts.
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  const src = tokens[index].attrGet("src") ?? "";
  if (attachments.has(src)) tokens[index].attrSet("src",attachments.get(src)!.url);
  else if (src.startsWith("/images/")) tokens[index].attrSet("src","https://kwon-s-w.github.io"+src);
  else return "[외부 이미지는 미리보기에서 숨김]";
  return defaultImage(tokens, index, options, env, self);
};

let diagramTimer: number | undefined;
function refresh() {
  window.clearTimeout(diagramTimer);
  if (preview.open) {
    pane.innerHTML = markdown.render(body.value);
    for (const p of pane.querySelectorAll("p")) {
      const match = p.textContent?.match(/^<video controls preload="metadata" src="([^"]+)"><\/video>$/);
      const file = match && attachments.get(match[1]);
      if (file) {
        const video = document.createElement("video");
        video.src = file.url;
        video.controls = true;
        p.replaceChildren(video);
      } else if (match || p.textContent?.startsWith('<iframe title="YouTube 영상"')) p.textContent = "▶ 외부 영상 · 발행 후 재생";
    }
    diagramTimer = window.setTimeout(() => void renderMermaid(pane), 250);
  }
  const url = new URL(newFile.href);
  const slug = field("slug");
  if (slug.validity.valid) url.searchParams.set("filename", slug.value + ".md");
  else url.searchParams.delete("filename");
  newFile.href = url.href;
}
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
field("pubDate").value = today();
async function initialize(){
  try {
    const state=await request<Snapshot>("state");
    topics.splice(0,topics.length,...state.topics);
    studio.dataset.head=state.head;
    inventory=state.posts.map(path=>({
      path,slug:path.split("/").pop()!.slice(0,-3),
      topic:path.split("/").slice(3,-1).join("/"),
    }));
    manager.select();
    renderPosts();
    studio.inert=false;
    mountAssistant(topics,manager);
    status.textContent="";
  } catch(error) {
    status.textContent=String(error)+" · kwon-s-w로 다시 로그인하거나 앱의 저장소 권한을 확인하세요.";
    return;
  }
  try {
    const cached=JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if(cached && !cached.editing) {
      for (const name of names) field(name).value = cached[name] ?? "";
      manager.select(cached.topic??[cached.group,cached.category].filter(Boolean).join("/"));
      draft.checked = cached.draft === true;
      status.textContent = "이 브라우저의 임시 글을 불러왔습니다.";
    } else if(cached?.editing) {
      if(confirm("임시저장한 수정본을 불러올까요?")){
        const saved=inventory.find(entry=>entry.path===cached.editing);
        for(const name of names)field(name).value=cached[name] ?? "";
        manager.select(cached.topic??[cached.group,cached.category].filter(Boolean).join("/"));
        draft.checked=cached.draft===true;
        if(saved && cached.head===studio.dataset.head){original=cached.original;editMode(saved);}
        else {status.textContent="저장소가 변경되어 새 글로 복구했습니다. 최근 원문을 먼저 확인하세요.";}
      }
    }
  } catch {status.textContent="임시저장 데이터를 확인하세요.";}
  refresh();
}
void initialize();
preview.addEventListener("toggle", refresh);
form.addEventListener("input", () => { status.textContent = ""; refresh(); });

document.querySelector("#save")!.addEventListener("click", () => {
  const values = Object.fromEntries(names.map(name => [name, field(name).value]));
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...values, topic:manager.current?.key, draft: draft.checked, editing:editing?.path, original, head:studio.dataset.head }));
    status.textContent = "현재 브라우저에 임시저장했습니다. 공용 기기라면 작업 후 지워 주세요.";
  } catch {
    status.textContent = "기기 저장에 실패했습니다. 파일로 다운로드하세요.";
  }
});
document.querySelector("#clear")!.addEventListener("click", () => {
  if (!confirm("현재 입력한 내용과 이 브라우저에 임시저장한 글을 지울까요?")) return;
  try {
    localStorage.removeItem(storageKey);
    for (const attachment of attachments.values()) URL.revokeObjectURL(attachment.url);
    attachments.clear();
    mediaStatus.textContent = "";
    resetPost();
    field("pubDate").value = today();
    refresh();
    status.textContent = "임시 글을 지웠습니다.";
  } catch {
    status.textContent = "임시저장한 글을 지우지 못했습니다.";
  }
});

const formats: Record<string, [string, string, string]> = {
  link: ["[","링크 설명","](https://example.com)"],
  heading: ["\n## ", "소제목", "\n"],
  bold: ["**", "강조할 내용", "**"],
  code: ["\n```bash\n", "echo hello", "\n```\n"],
  mermaid: ["\n\n```mermaid\n", "flowchart LR\n    A[요청] --> B[Service]\n    B --> C[Pod]", "\n```\n\n"],
  diagram: ["\n\n> #### ", "핵심 개념", "\n>\n> - **첫 번째 항목** 설명을 입력하세요.\n> - **두 번째 항목** 설명을 입력하세요.\n> - **세 번째 항목** 설명을 입력하세요.\n\n"],
  compare: ["\n\n> #### ", "변경 전후 비교", "\n>\n> | 구분 | 내용 |\n> | --- | --- |\n> | 변경 전 | 기존 설정 |\n> | 변경 후 | **추가한 설정** 기존 설정 |\n\n"],
  image: ["![", "이미지 설명", "](/images/example.png)"],
  table: ["\n", "| 열 1 | 열 2 |\n| --- | --- |\n| 내용 | 내용 |", "\n"],
};
form.querySelectorAll<HTMLButtonElement>("[data-format]").forEach(button => {
  button.addEventListener("click", () => {
    const [prefix, sample, suffix] = formats[button.dataset.format!];
    const start = body.selectionStart;
    const value = body.value.slice(start, body.selectionEnd) || sample;
    body.setRangeText(prefix + value + suffix);
    body.focus();
    body.setSelectionRange(start + prefix.length, start + prefix.length + value.length);
    body.dispatchEvent(new Event("input", { bubbles: true }));
  });
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  const selected=manager.current;
  if(!selected){status.textContent="분류를 선택해 주세요.";return;}
  for (const name of ["title", "description", "body"]) {
    if (!field(name).value.trim()) {
      field(name).focus();
      status.textContent = "공백만 있는 칸을 채워 주세요.";
      return;
    }
  }
  const tags = field("tags").value.split(",").map(tag => tag.trim()).filter(Boolean);
  const meta = {
    ...original,
    title: field("title").value.trim(),
    description: field("description").value.trim(),
    pubDate: field("pubDate").value,
    slug: field("slug").value,
    topic: selected.key,
    category: selected.node.name,
    tags: [...new Set(tags)],
    draft: draft.checked,
  };
  const yaml = Object.entries(meta).map(([key, value]) => key + ": " + JSON.stringify(value));
  const file = ["---", ...yaml, "---", "", body.value, ""].join("\n");
  if ((event.submitter as HTMLButtonElement)?.value === "publish") {
    if (draft.checked) { status.textContent = "발행하려면 초안 표시를 해제하세요."; return; }
    if (inventory.some(p => p !== editing && p.slug === meta.slug)) { status.textContent = "이미 있는 글 주소입니다."; return; }
    const folder=meta.topic.length>120?"":meta.topic+"/";
    const path=editing?.path ?? "src/content/blog/"+folder+meta.slug+".md";
    const files:Files = new Map([[path,file]]);
    for (const [path,attachment] of attachments) if (body.value.includes(path)) files.set("public"+path,attachment.file);
    if (body.value.match(/\/(?:images|videos)\/upload-[\w-]+\.\w+/g)?.some(path => !attachments.has(path) && !editing)) {
      status.textContent = "임시저장한 첨부 파일을 다시 선택하고 이전 경로를 지워 주세요."; return;
    }
    if(await send(files,status,editing?"edit":"create")){
      const entry={slug:meta.slug,topic:meta.topic,path};
      if(editing)inventory.splice(inventory.indexOf(editing),1,entry);
      else inventory.push(entry);
      original=meta;
      discardAttachments();
      editMode(entry);
      renderPosts();
    }
    return;
  }
  const filename = field("slug").value + ".md";
  if ((event.submitter as HTMLButtonElement | null)?.value === "copy") {
    try {
      await navigator.clipboard.writeText(file);
      status.textContent = `복사했습니다. GitHub 새 파일에 붙여넣고 ${filename} 이름을 확인하세요.`;
    } catch {
      status.textContent = "복사가 차단되었습니다. .md 파일을 다운로드하세요.";
    }
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([file], { type: "text/markdown;charset=utf-8" }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  status.textContent = filename + " 다운로드를 시작했습니다.";
});

document.querySelector("#save-topics")!.addEventListener("click",async()=>{
  if (manager.dirty) await send(new Map(),topicStatus);
  else topicStatus.textContent = "저장할 변경사항이 없습니다.";
});
async function send(files:Files, output:HTMLOutputElement, mode:Action="topics") {
  if (manager.dirty) files.set("src/topics.json",JSON.stringify(topics,null,2)+"\n");
  if (mode!=="delete" && !confirm("main에 저장하고 공개 배포할까요? ("+files.size+"개 파일)")) return false;
  studio.inert = true;
  postList.inert=true;
  output.textContent = "GitHub에 저장 중…";
  try {
    studio.dataset.head = await saveRemote(studio.dataset.head!,files,mode);
    manager.saved();
    output.textContent = "GitHub 저장 완료 · Actions에서 배포 결과를 확인하세요.";
    return true;
  } catch(error) {
    output.textContent = String(error);
    return false;
  } finally { studio.inert = false; postList.inert=false; }
}
