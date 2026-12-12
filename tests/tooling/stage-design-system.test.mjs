// Design System staging (docs/designs/shared/design-system.md R5): the AI media agent rules stay out of the published
// file table, and links to them from published files point to GitHub.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("stage leaves out ai-media.md and image-series.md and links them on GitHub", () => {
  const { root, files } = JSON.parse(execFileSync(process.execPath, ["scripts/docs/stage-design-system.mjs"], { encoding: "utf8" }));
  const staged = Object.keys(files);
  assert.ok(staged.includes("project/README.md"));
  assert.ok(staged.includes("project/advertising-images.md"));
  assert.ok(!staged.some((f) => /\/(ai-media|image-series)\.md$/.test(f)), staged.join(", "));
  const readme = readFileSync(`${root}/project/README.md`, "utf8");
  assert.match(readme, /\]\(https:\/\/github\.com\/advertruongthinh-code\/TruongThinhWebsite\/blob\/main\/design-system\/ai-media\.md\)/);
  assert.doesNotMatch(readme, /\]\(ai-media\.md\)/);
});
