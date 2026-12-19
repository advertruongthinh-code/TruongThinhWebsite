// Design System staging (docs/designs/shared/design-system.md R5): every design-system/ file is staged, and links
// leaving design-system/ point to GitHub.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("stage publishes design-system/ and links files outside it on GitHub", () => {
  const { root, files } = JSON.parse(execFileSync(process.execPath, ["scripts/docs/stage-design-system.mjs"], { encoding: "utf8" }));
  const staged = Object.keys(files);
  assert.ok(staged.includes("project/README.md"));
  assert.ok(staged.includes("project/advertising-images.md"));
  const readme = readFileSync(`${root}/project/README.md`, "utf8");
  assert.match(readme, /\]\(https:\/\/github\.com\/advertruongthinh-code\/TruongThinhWebsite\/blob\/main\/[^)]+\)/);
  assert.doesNotMatch(readme, /\]\(\.\.\//);
});
