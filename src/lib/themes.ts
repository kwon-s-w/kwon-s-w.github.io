// A shared palette keeps the editor and the generated site consistent.
export const themes = [
  { id: "ai", name: "라벤더 · 별빛", color: "#c4a7ff", path: "M10 3Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 3ZM19 2v6m-3-3h6" },
  { id: "cloud-native", name: "하늘색 · 구름", color: "#78c5ff", path: "M6 18a4.5 4.5 0 0 1-.4-9A6.5 6.5 0 0 1 18 10a4 4 0 0 1 0 8Z" },
  { id: "security", name: "코랄 · 방패", color: "#ff879b", path: "M12 2 3.5 5.5v6Q4 18 12 22q8-4 8.5-10.5v-6ZM8.5 12l2.5 2.5 5-5" },
  { id: "infrastructure", name: "민트 · 서버", color: "#5ee4b6", path: "M3 4h18v6H3zM3 14h18v6H3zM7 7h1M7 17h1" },
  { id: "devops", name: "오렌지 · 터미널", color: "#ffac70", path: "M4 5l7 7-7 7m9-1h8" },
  { id: "development", name: "골드 · 코드", color: "#f9d568", path: "M7 6l-5 6 5 6m10-12 5 6-5 6M14 3l-4 18" },
  { id: "network", name: "시안 · 연결", color: "#51e1ef", path: "M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4" },
  { id: "architecture", name: "핑크 · 레이어", color: "#ff9ace", path: "M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5" },
  { id: "embedded", name: "연두 · 칩", color: "#b5df77", path: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3" },
];
export type Theme = typeof themes[number];
export function themeFor(id: string, preset?: string) {
  const hash = Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
  return themes.find(t => t.id === (preset || id)) ?? themes[hash % themes.length];
}
