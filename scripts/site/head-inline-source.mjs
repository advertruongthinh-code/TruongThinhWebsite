// The <head> script every page inlines, and the CMS preview copies (build-admin.mjs): the motion tokens for the classic page
// scripts (motion.js, detail.js cannot import masonry/motion-tokens.mjs), then src/site/head-inline.js. CURVE holds each
// easing's four points for APIs that take numbers (Locomotive's scrollTo). One source keeps the preview equal to the build.
import { readFileSync } from "node:fs";
import path from "node:path";
import { DUR, EASE } from "../../src/site/masonry/motion-tokens.mjs";
import { siteRoot } from "./lib.mjs";

export function headInlineSource() {
  const CURVE = Object.fromEntries(Object.entries(EASE).map(([key, value]) => [key, value.match(/-?[\d.]+/g).map(Number)]));
  return `window.TruongThinhTokens = Object.freeze(${JSON.stringify({ DUR, EASE, CURVE })});\n${readFileSync(path.join(siteRoot, "head-inline.js"), "utf8")}`;
}
