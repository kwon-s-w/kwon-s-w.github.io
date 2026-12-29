// Astro/Shiki marks the pre, while MarkdownIt marks the nested code element.
const selector = 'pre[data-language="mermaid" i] > code, pre > code.language-mermaid';
let nextId = 0;

async function loadMermaid() {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    // Native SVG text keeps multiline labels valid in a standalone SVG image.
    htmlLabels: false,
    fontFamily: '"Malgun Gothic", "Apple SD Gothic Neo", sans-serif',
  });
  return mermaid;
}

let library: ReturnType<typeof loadMermaid> | undefined;

export async function renderMermaid(root: HTMLElement) {
  for (const code of root.querySelectorAll<HTMLElement>(selector)) {
    // The editor may have replaced this entire preview during a previous render.
    if (!root.contains(code)) return;
    const block = code.parentElement!;
    const source = code.textContent?.trim();
    if (!source) continue;

    try {
      const mermaid = await (library ??= loadMermaid());
      if (!root.contains(code)) return;
      const { svg } = await mermaid.render(`note-diagram-${++nextId}`, source);
      if (!root.contains(code)) return;

      // Keep the generated SVG out of the editor DOM and avoid external image hosts.
      const vector = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
      const image = new Image();
      if (vector instanceof SVGSVGElement && vector.viewBox.baseVal.width > 0) {
        image.width = Math.ceil(vector.viewBox.baseVal.width);
      }
      image.alt = vector.querySelector("title")?.textContent || "Mermaid 다이어그램";
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      try {
        image.src = url;
        await image.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      if (!root.contains(code)) return;
      const figure = document.createElement("figure");
      figure.className = "mermaid-figure";
      figure.append(image);
      block.replaceWith(figure);
    } catch {
      if (!root.contains(code)) return;
      const hint = document.createElement("p");
      hint.className = "mermaid-error";
      hint.textContent = "Mermaid 도식을 표시할 수 없어 원문을 보여 드립니다.";
      block.before(hint);
    }
  }
}
