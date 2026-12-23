const apiRoot = "https://api.github.com/repos/kwon-s-w/kwon-s-w.github.io/git/";
export type Files = Map<string, string | File>;

export async function publish(token: string, expected: string, files: Files, message: string) {
  async function api(path: string, data?: object, method = data ? "POST" : "GET") {
    const result = await fetch(apiRoot + path, {
      method, cache: "no-store", redirect: "error",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: data && JSON.stringify(data),
    });
    if (!result.ok) {
      const hint = result.status === 401 ? "토큰 또는 만료일을 확인하세요."
        : [403,404].includes(result.status) ? "저장소 선택과 Contents 쓰기 권한을 확인하세요."
        : "최신 배포를 확인하고 새로고침하세요.";
      throw new Error("GitHub " + result.status + " · " + hint);
    }
    return result.json();
  }
  const head = (await api("ref/heads/main")).object.sha;
  if (!expected || expected !== head) throw new Error("저장소가 변경됐습니다. 글을 임시저장하고 최신 배포 후 새로고침하세요.");
  const base = (await api("commits/" + head)).tree.sha;
  const tree = [];
  for (const [path, value] of files) {
    const entry = {path, mode:"100644", type:"blob"};
    if (typeof value === "string") tree.push({...entry, content:value});
    else {
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => {
          const data = String(reader.result);
          resolve(data.slice(data.indexOf(",") + 1));
        };
        reader.readAsDataURL(value);
      });
      const blob = await api("blobs", {content, encoding:"base64"});
      tree.push({...entry, sha:blob.sha});
    }
  }
  const next = await api("trees",{base_tree:base,tree});
  const commit = await api("commits",{message,tree:next.sha,parents:[head]});
  await api("refs/heads/main",{sha:commit.sha,force:false},"PATCH");
  return commit.sha;
}
