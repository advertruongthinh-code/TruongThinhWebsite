// ci-evidence-shots.md R3 (ops#9 PR3h): the CI reviewer's verdict file decides the ai-review check; anything unreadable is "cần sửa".
import assert from "node:assert/strict";
import { test } from "node:test";
import { commentBody, parseVerdict } from "../../scripts/ci/ai-review.mjs";

test("a clean verdict passes, a blocking one and a broken file do not", () => {
  assert.equal(parseVerdict(JSON.stringify({ verdict: "đạt", findings: [] })).verdict, "đạt");
  assert.equal(parseVerdict(JSON.stringify({ verdict: "cần sửa", findings: [{ severity: "chặn merge" }] })).verdict, "cần sửa");
  assert.equal(parseVerdict("not json").verdict, "cần sửa");
  assert.equal(parseVerdict(JSON.stringify({ verdict: "ok" })).verdict, "cần sửa", "an unknown verdict is not a pass");
  assert.match(parseVerdict(JSON.stringify({})).error, /missing or unknown/);
});

test("the comment carries the reviewed commit and one line per finding", () => {
  const body = commentBody({ verdict: "cần sửa", findings: [{ severity: "chặn merge", file: "a.js", line: 3, problem: "Sai.", fix: "Sửa." }], error: null }, "abc123");
  assert.match(body, /^<!-- ai-review sha=abc123 verdict=cần sửa -->/);
  assert.match(body, /\*\*chặn merge\*\* `a.js:3`: Sai\. Sửa: Sửa\./);
  assert.match(commentBody({ verdict: "đạt", findings: [], error: null }, "x"), /Không có finding\./);
});
