// Dependency audit (scripts/ci/audit.mjs, ci-test-suites R16): only a critical advisory blocks; the table lists every one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize, table } from "../../scripts/ci/audit.mjs";

const advisory = (severity, module_name) => ({
  severity, module_name, url: `https://github.com/advisories/${module_name}`,
  findings: [{ paths: [`.>${module_name}`] }],
});

test("moderate and high advisories are listed but do not block", () => {
  const summary = summarize({
    advisories: { 1: advisory("moderate", "css-what"), 2: advisory("high", "tar") },
    metadata: { vulnerabilities: { moderate: 1, high: 1 } },
  });
  assert.equal(summary.rows.length, 2);
  assert.deepEqual(summary.blocking, []);
  assert.match(table(summary), /0 critical, 1 high, 1 moderate, 0 low/);
  assert.match(table(summary), /\| high \| tar \| `.>tar` \|/);
});

test("a critical advisory blocks", () => {
  const summary = summarize({ advisories: { 3: advisory("critical", "evil") }, metadata: { vulnerabilities: { critical: 1 } } });
  assert.deepEqual(summary.blocking.map((row) => row.module), ["evil"]);
});

test("a clean report has no table rows", () => {
  const summary = summarize({ advisories: {}, metadata: { vulnerabilities: {} } });
  assert.equal(table(summary), "Dependency audit: 0 critical, 0 high, 0 moderate, 0 low");
});
