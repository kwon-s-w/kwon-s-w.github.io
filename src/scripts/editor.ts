import MarkdownIt from "markdown-it";

const form = document.querySelector<HTMLFormElement>("#editor")!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const body = form.querySelector("textarea")!;
const status = form.querySelector("output")!;
const draft = field("draft");
const preview = form.querySelector("details")!;
const pane = document.querySelector<HTMLElement>("#preview")!;
const newFile = document.querySelector<HTMLAnchorElement>("#new-file")!;
const storageKey = "engineering-notes:local-draft";
const names = ["slug", "title", "pubDate", "category", "tags", "description", "body"];
const markdown = new MarkdownIt({ html: false });
const defaultImage = markdown.renderer.rules.image!;
// Keep previewing a private draft from contacting remote image hosts.
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  const src = tokens[index].attrGet("src") ?? "";
  if (!src.startsWith("/images/")) return "[외부 이미지는 미리보기에서 숨김]";
  return defaultImage(tokens, index, options, env, self);
};

function refresh() {
  if (preview.open) pane.innerHTML = markdown.render(body.value);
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
    form.reset();
    field("pubDate").value = today();
    refresh();
    status.textContent = "임시 글을 지웠습니다.";
  } catch {
    status.textContent = "임시저장한 글을 지우지 못했습니다.";
  }
});

const formats: Record<string, [string, string, string]> = {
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
    category: field("category").value.trim(),
    tags: [...new Set(tags)],
    draft: draft.checked,
  };
  const yaml = Object.entries(meta).map(([key, value]) => key + ": " + JSON.stringify(value));
  const file = ["---", ...yaml, "---", "", body.value, ""].join("\n");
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
