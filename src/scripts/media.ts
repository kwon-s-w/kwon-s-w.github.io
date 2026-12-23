const extensions = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"],
  ["image/gif", "gif"], ["video/mp4", "mp4"], ["video/webm", "webm"],
]);

// Do not flatten animated formats to their first frame.
async function isAnimated(file: File) {
  if (file.type === "image/gif") return true;
  if (file.type === "image/jpeg") return false;
  const view = new DataView(await file.arrayBuffer());
  const png = file.type === "image/png";
  for (let i = png ? 8 : 12; i + 8 <= view.byteLength;) {
    const type = view.getUint32(i + (png ? 4 : 0));
    if (type === 0x6163544c || type === 0x414e494d) return true; // acTL or ANIM
    if (png && type === 0x49444154) return false; // IDAT
    const size = view.getUint32(i + (png ? 0 : 4), !png);
    i += png ? size + 12 : size + 8 + size % 2;
  }
  return false;
}

async function compress(file: File) {
  if (await isAnimated(file)) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/webp", 0.9));
    if (!encoded || encoded.type !== "image/webp" || !encoded.size || encoded.size >= file.size) return file;
    return new File([encoded], file.name.replace(/\.[^.]+$/, "") + ".webp", {type: encoded.type});
  } finally {
    bitmap.close();
  }
}

export async function prepareMedia(original: File) {
  const video = original.type.startsWith("video/");
  const limit = video ? 50 : 20;
  if (!extensions.has(original.type)) throw Error("PNG, JPG, WebP, GIF, MP4, WebM만 지원합니다.");
  if (!original.size || original.size > limit * 1024 ** 2) throw Error("빈 파일이거나 " + limit + "MB를 초과합니다.");
  const file = video ? original : await compress(original).catch(() => original);
  const path = (video ? "/videos/" : "/images/") + "upload-" + crypto.randomUUID() + "." + extensions.get(file.type);
  const size = (bytes: number) => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.ceil(bytes / 1024) + " KB";
  const result = file === original ? "원본 유지" : "WebP " + size(file.size);
  return { file, path, video, summary: original.name + " · " + size(original.size) + " → " + result };
}
