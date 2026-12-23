import { themeFor } from "../lib/themes";
import { prepareMedia } from "./media";
import topics from "../topics.json";
import { publish, type Files } from "./publish";
import MarkdownIt from "markdown-it";

const form = document.querySelector<HTMLFormElement>("#editor")!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const body = form.querySelector("textarea")!;
const status = document.querySelector<HTMLOutputElement>("#message")!;
const draft = field("draft");
const preview = document.querySelector<HTMLDetailsElement>("details:has(#preview)")!;
const pane = document.querySelector<HTMLElement>("#preview")!;
const newFile = document.querySelector<HTMLAnchorElement>("#new-file")!;
const storageKey = "engineering-notes:local-draft";
const names = ["slug", "title", "pubDate", "group", "category", "tags", "description", "body"];
const studio = document.querySelector<HTMLElement>("#studio")!;
const inventory: {slug:string,topic?:string}[] = JSON.parse(studio.dataset.inventory!);
const token = document.querySelector<HTMLInputElement>("#token")!;
const topicStatus = document.querySelector<HTMLOutputElement>("#topic-status")!;
const group = form.querySelector<HTMLSelectElement>("[name=group]")!;
const category = form.querySelector<HTMLSelectElement>("[name=category]")!;
const current = () => topics.find(t => t.id === group.value);
let dirty = false;
function populate(select: HTMLSelectElement, items: {id:string,name:string}[], id:string) {
  select.replaceChildren(...items.map(t => new Option(t.name,t.id)));
  if (items.some(t => t.id === id)) select.value = id;
}
const presets = form.querySelectorAll<HTMLInputElement>("[name=theme]");
function syncTheme() {
  const parent = current();
  const selected = parent && themeFor(parent.id, parent.theme);
  for (const radio of presets) {
    radio.checked = radio.value === selected?.id;
    radio.disabled = !parent;
  }
  pane.style.setProperty("--topic", selected?.color ?? "");
}
for (const radio of presets) radio.onchange = () => {
  const parent = current();
  if (!parent) return;
  parent.theme = radio.value;
  dirty = true;
  syncTheme();
  topicStatus.textContent = "저장 전 변경사항이 있습니다.";
};
function selectTopic(parent = group.value, child = category.value) {
  populate(group,topics,parent);
  populate(category,current()?.children ?? [],child);
  syncTheme();
}
selectTopic();
group.onchange = () => selectTopic();
document.querySelector("#forget")!.addEventListener("click", () => token.value = "");
window.addEventListener("pagehide", () => token.value = "");
form.querySelectorAll<HTMLButtonElement>("[data-level]").forEach(button => {
  button.onclick = () => {
    const sub = button.dataset.level === "1";
    const items = sub ? current()?.children : topics;
    const selected = sub ? category.value : group.value;
    const item = items?.find(t => t.id === selected);
    const action = Number(button.dataset.action);
    if (!items || (action && !item)) return alert("먼저 분류를 선택하세요.");
    if (action === 2) {
      const key = sub ? group.value + "/" + selected : selected;
      if ((!sub && current()?.children.length) || inventory.some(p => p.topic === key || p.topic?.startsWith(key+"/")))
        return alert("글 또는 하위 분류가 있습니다.");
      if (!confirm(item!.name + " 분류를 삭제할까요?")) return;
      items.splice(items.indexOf(item!),1);
      selectTopic();
    } else {
      const name = prompt("화면에 표시할 이름", action ? item!.name : "")?.trim();
      if (!name) return;
      if (items.some(t => t.name === name)) return alert("이미 있는 이름입니다.");
      if (action) {
        item!.name = name;
        selectTopic();
      } else {
        const id = prompt("고정 폴더명 (영문 소문자, 숫자, 하이픈)",name.toLowerCase().replaceAll(" ","-"))?.trim();
        if (!id) return;
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || items.some(t => t.id === id)) return alert("사용할 수 없는 폴더명입니다.");
        if (sub) current()!.children.push({id,name});
        else topics.push({id,name,theme:themeFor(id).id,children:[]});
        selectTopic(sub ? group.value : id,sub ? id : "");
      }
    }
    dirty = true;
    topicStatus.textContent = "저장 전 변경사항이 있습니다.";
  };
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
  else if (!src.startsWith("/images/")) return "[외부 이미지는 미리보기에서 숨김]";
  return defaultImage(tokens, index, options, env, self);
};

function refresh() {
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
try {
  const cached = JSON.parse(localStorage.getItem(storageKey) ?? "null");
  if (cached) {
    for (const name of names) field(name).value = cached[name] ?? "";
    selectTopic(cached.group,cached.category);
    draft.checked = cached.draft === true;
    status.textContent = "이 브라우저의 임시 글을 불러왔습니다.";
  }
} catch {
  status.textContent = "임시 글을 불러올 수 없습니다. 다운로드로 보관하세요.";
}
refresh();
preview.addEventListener("toggle", refresh);
form.addEventListener("input", () => { status.textContent = ""; refresh(); });

document.querySelector("#save")!.addEventListener("click", () => {
  const values = Object.fromEntries(names.map(name => [name, field(name).value]));
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...values, draft: draft.checked }));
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
    form.reset();
    selectTopic();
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
  for (const name of ["title", "category", "description", "body"]) {
    if (!field(name).value.trim()) {
      field(name).focus();
      status.textContent = "공백만 있는 칸을 채워 주세요.";
      return;
    }
  }
  const tags = field("tags").value.split(",").map(tag => tag.trim()).filter(Boolean);
  const meta = {
    title: field("title").value.trim(),
    description: field("description").value.trim(),
    pubDate: field("pubDate").value,
    slug: field("slug").value,
    topic: group.value + "/" + category.value,
    category: category.selectedOptions[0].text,
    tags: [...new Set(tags)],
    draft: draft.checked,
  };
  const yaml = Object.entries(meta).map(([key, value]) => key + ": " + JSON.stringify(value));
  const file = ["---", ...yaml, "---", "", body.value, ""].join("\n");
  if ((event.submitter as HTMLButtonElement)?.value === "publish") {
    if (draft.checked) { status.textContent = "발행하려면 초안 표시를 해제하세요."; return; }
    if (inventory.some(p => p.slug === meta.slug)) { status.textContent = "이미 있는 글 주소입니다."; return; }
    const files:Files = new Map([["src/content/blog/"+meta.topic+"/"+meta.slug+".md",file]]);
    for (const [path,attachment] of attachments) if (body.value.includes(path)) files.set("public"+path,attachment.file);
    if (body.value.match(/\/(?:images|videos)\/upload-[\w-]+\.\w+/g)?.some(path => !attachments.has(path))) {
      status.textContent = "임시저장한 첨부 파일을 다시 선택하고 이전 경로를 지워 주세요."; return;
    }
    if (await send(files,"Publish "+meta.slug,status)) inventory.push({slug:meta.slug,topic:meta.topic});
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
  if (dirty) await send(new Map(),"Update blog categories",topicStatus);
  else topicStatus.textContent = "저장할 변경사항이 없습니다.";
});
async function send(files:Files, message:string, output:HTMLOutputElement) {
  if (!token.value.trim()) {
    document.querySelector<HTMLDetailsElement>(".access")!.open = true;
    token.focus();
    output.textContent = "먼저 GitHub 토큰을 입력하세요.";
    return false;
  }
  if (dirty) files.set("src/topics.json",JSON.stringify(topics,null,2)+"\n");
  if (!confirm("main에 저장하고 공개 배포할까요? ("+files.size+"개 파일)")) return false;
  form.inert = true;
  output.textContent = "GitHub에 저장 중…";
  try {
    studio.dataset.head = await publish(token.value.trim(),studio.dataset.head!,files,message);
    dirty = false;
    topicStatus.textContent = "";
    output.textContent = "GitHub 저장 완료 · Actions에서 배포 결과를 확인하세요.";
    return true;
  } catch(error) {
    output.textContent = String(error);
    return false;
  } finally { form.inert = false; token.value = ""; }
}
