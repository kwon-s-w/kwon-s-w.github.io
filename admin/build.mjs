import { build } from "astro";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";

const out = await mkdtemp(resolve(".admin-build-"));
try {
  await build({
    configFile: false,
    site: "https://kwon-s-w.github.io",
    outDir: out,
    integrations: [{
      name: "private-editor",
      hooks: {
        "astro:config:setup"({ injectRoute }) {
          injectRoute({ pattern: "/admin", entrypoint: new URL("../src/local/admin/index.astro", import.meta.url) });
        },
      },
    }],
  });
  await mkdir(".admin-assets", {recursive:true});
  for (const folder of ["_astro","admin"]) {
    await cp(resolve(out,folder),resolve(".admin-assets",folder),{recursive:true});
  }
} finally {
  await rm(out,{recursive:true,force:true});
}
