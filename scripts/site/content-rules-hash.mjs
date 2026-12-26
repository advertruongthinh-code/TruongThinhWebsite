// The `contract` field of build-info.json (docs/designs/cms/cms-data.md R6): two builds with the same hash read CMS content the same
// way, so content made for one can be built with the code of the other.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { projectRoot } from "./lib.mjs";

const RULES = ["src/cms/contract.ts", "src/cms/projection.ts"];
// Read as text too: a field declared only as a TypeScript type leaves no trace in the bundle and older code drops it without an
// error, and a change of how the snapshot is read changes its id for the same content.
const TEXT = ["src/cms/contract.ts", "src/cms/media-ref.ts", "scripts/site/home-news.mjs", "src/cms/collect-snapshot.ts", "scripts/cms/fetch-snapshot.mjs"];

export async function contentRulesHash(root = projectRoot) {
  const { outputFiles } = await build({ entryPoints: RULES, absWorkingDir: root, bundle: true, minify: true, format: "esm", legalComments: "none", write: false, outdir: "out", logLevel: "error" });
  const texts = await Promise.all(TEXT.map((file) => readFile(path.join(root, file), "utf8")));
  return createHash("sha256").update(JSON.stringify([...outputFiles.map(({ text }) => text), ...texts])).digest("hex");
}
