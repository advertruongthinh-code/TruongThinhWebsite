// Legacy pattern gate (docs/designs/shared/ci-test-suites.md R17): a finding in a changed file blocks, an exempt one does not,
// a finding in an unchanged file is only reported. The report below has the shape of `legacy-scan --json` (CLI 1.0.2).
import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, exemption, flatten } from "../../scripts/ci/legacy-scan.mjs";

const report = {
  guides: [
    { guideId: "dialog", rules: [{ ruleId: "dialog", findings: [{ file: "viewer.mjs", line: 3, message: "backdrop click" }] }] },
    { guideId: "js", rules: [{ ruleId: "js/promise-with-resolvers", findings: [
      { file: "motion.js", line: 2, message: "deferred promise" },
      { file: "old.js", line: 1, message: "deferred promise" },
    ] }] },
    { guideId: "dynamic-sibling-styling", rules: [{ ruleId: "dynamic-sibling-styling/css", findings: [{ file: "style.css", line: 2, message: "nth-child" }] }] },
  ],
};

const files = {
  "src/site/viewer.mjs": ["const a = 1;", "", "dialog.addEventListener(\"click\", close);"],
  "src/site/motion.js": ["// legacy-scan-exempt js/promise-with-resolvers: kept for the test", "new Promise((r) => { done = r; });"],
  "src/site/old.js": ["new Promise((r) => { done = r; });"],
  "src/site/style.css": ["/* legacy-scan-exempt dynamic-sibling-styling/css: fallback for older browsers */", ".a:nth-child(1) { --i: 1; }"],
  "src/site/clean.js": ["const { promise, resolve } = Promise.withResolvers();"],
};
const read = (file) => files[file];

test("flatten gives repository paths under src/site and keeps the rule id", () => {
  const findings = flatten(report);
  assert.deepEqual(findings.map((f) => `${f.file}:${f.line} ${f.ruleId}`), [
    "src/site/viewer.mjs:3 dialog",
    "src/site/motion.js:2 js/promise-with-resolvers",
    "src/site/old.js:1 js/promise-with-resolvers",
    "src/site/style.css:2 dynamic-sibling-styling/css",
  ]);
});

test("a finding in a changed file blocks, an exempt one passes, an unchanged file is only reported, a clean file has nothing", () => {
  const changed = ["src/site/viewer.mjs", "src/site/motion.js", "src/site/style.css", "src/site/clean.js"];
  const { blocking, exempt, reported } = evaluate(flatten(report), changed, read);
  assert.deepEqual(blocking.map((f) => f.file), ["src/site/viewer.mjs"]);
  assert.deepEqual(exempt.map((f) => [f.file, f.reason]), [
    ["src/site/motion.js", "kept for the test"],
    ["src/site/style.css", "fallback for older browsers"],
  ]);
  assert.deepEqual(reported.map((f) => f.file), ["src/site/old.js"]);
  assert.ok(![...blocking, ...exempt, ...reported].some((f) => f.file === "src/site/clean.js"));
});

test("an exemption needs the finding's rule id and a reason, on the finding line or the line above", () => {
  const finding = { ruleId: "dialog", line: 2 };
  assert.equal(exemption(["", "x(); // legacy-scan-exempt dialog: same line"], finding), "same line");
  assert.equal(exemption(["<!-- legacy-scan-exempt dialog: html comment -->", "x"], finding), "html comment");
  assert.equal(exemption(["// legacy-scan-exempt js/promise-with-resolvers: other rule", "x"], finding), "");
  assert.equal(exemption(["/* legacy-scan-exempt dialog: */", "x"], finding), "");
  assert.equal(exemption(["// legacy-scan-exempt dialog: two lines up", "", "x"], { ruleId: "dialog", line: 3 }), "");
});
