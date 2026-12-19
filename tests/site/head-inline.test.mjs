import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { JXL_WIDTHS, WEBP_WIDTHS } from "../../scripts/site/media-src.mjs";

// head-inline.js is a classic script and cannot import media-src.mjs, so it repeats the variant widths: the hero preload lists and
// the variant name pattern must stay equal to the one definition the build uses.
test("head-inline.js uses the variant widths of media-src.mjs", async () => {
  const source = await readFile(new URL("../../src/site/head-inline.js", import.meta.url), "utf8");
  const lists = [...source.matchAll(/preload\("(webp|jxl)", \[([\d, ]+)\]\)/g)].map(([, format, widths]) => [format, widths]);
  assert.ok(lists.length >= 2, "hero preload lists found");
  for (const [format, widths] of lists) assert.equal(widths, (format === "jxl" ? JXL_WIDTHS : WEBP_WIDTHS).join(", "), format);
  assert.match(source, new RegExp(`-\\(\\?:${JXL_WIDTHS.join("\\|")}\\)`), "VARIANT pattern");
});
