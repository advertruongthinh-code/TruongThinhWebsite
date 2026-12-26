// The HUD of a staging build (docs/designs/cms/cms-staging-hud.md R5): one script file and one loader tag in the head of
// every page, before the scripts of the site: the HUD must see wheel, touch and keys first (src/staging-hud/main.ts).
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { projectRoot } from "./lib.mjs";

const TAG = '<script type="module" src="/staging-hud.js"></script>';

export async function bundleHud() {
  const { outputFiles } = await build({
    entryPoints: [path.join(projectRoot, "src/staging-hud/main.ts")],
    bundle: true, minify: true, format: "esm", target: "es2022", write: false, loader: { ".css": "text" }, logLevel: "warning",
  });
  return outputFiles[0].text;
}

export function withHudTag(html, file = "page") {
  const at = html.indexOf("</head>");
  if (at < 0) throw new Error(`${file}: no </head> for the staging HUD`);
  return `${html.slice(0, at)}${TAG}${html.slice(at)}`;
}

export async function addStagingHud(outputRoot) {
  await writeFile(path.join(outputRoot, "staging-hud.js"), await bundleHud(), "utf8");
  const pages = (await readdir(outputRoot, { recursive: true })).filter((name) => name.endsWith(".html")).map((name) => path.join(outputRoot, name));
  await Promise.all(pages.map(async (page) => writeFile(page, withHudTag(await readFile(page, "utf8"), page), "utf8")));
}
