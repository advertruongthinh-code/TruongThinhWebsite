// Nightly CI card (ci-test-suites R13): the card line names the red suites and the run; a green run reads "xanh lại".
import assert from "node:assert/strict";
import { test } from "node:test";
import { redSuites, runLine } from "../../scripts/ci/nightly-card.mjs";

test("red suites skip the aggregate and deploy jobs", () => {
  const jobs = [
    { name: "select", conclusion: "success" },
    { name: "header", conclusion: "failure" },
    { name: "adv-grid", conclusion: "failure" },
    { name: "media-card", conclusion: "cancelled" },
    { name: "static-release", conclusion: "failure" },
    { name: "fast", conclusion: "success" },
  ];
  assert.deepEqual(redSuites(jobs), ["adv-grid", "header"]);
});

test("suspects: merged PR numbers once each, and one line per red suite", async () => {
  const { mergedPrs, suspectLine } = await import("../../scripts/ci/nightly-card.mjs");
  assert.deepEqual(mergedPrs(["Merge pull request #1431 from a/b\n\nx", "fix: y", "Merge pull request #1419 from a/c", "Merge pull request #1431 from a/b"]), [1431, 1419]);
  assert.equal(
    suspectLine("header", { since: "2026-12-11", direct: [1430], shared: [1431, 1469] }),
    "- header: chạm file của suite #1430; qua file dùng chung #1431, #1469 (gộp sau đêm xanh 2026-12-11)",
  );
  assert.match(suspectLine("adv-grid", { since: "2026-12-11" }), /không PR nào/);
  assert.match(suspectLine("brand", {}), /chưa thấy đêm xanh/);
});

test("touch: website files only; tooling and unowned files do not name a PR", async () => {
  const { touch } = await import("../../scripts/ci/nightly-card.mjs");
  assert.equal(touch(["src/site/style.css", "docs/x.md"], "header"), "shared");
  assert.equal(touch(["package.json", "scripts/ci/suites.mjs", "AGENTS.md"], "header"), null);
  assert.equal(touch(["src/site/residential/index.html"], "footer"), "direct");
  assert.equal(touch(["src/site/residential/index.html"], "header"), null);
});

test("one line per run", () => {
  const runUrl = "https://github.com/o/r/actions/runs/1";
  assert.equal(runLine({ date: "2026-11-23", failed: ["adv-grid", "header"], runUrl }), `2026-11-23: đỏ 2 suite (adv-grid, header) - ${runUrl}`);
  assert.equal(runLine({ date: "2026-11-23", failed: [], runUrl }), `2026-11-23: xanh lại - ${runUrl}`);
});

// nightly-report.yml (06:00 Vietnam time) reads the scheduled ci.yml run that the PC ran overnight (scripts/tooling/pc-ci/README.md).
test("nightlyStatus: green only when the scheduled run of the last 24 hours succeeded and cms-cron is green", async () => {
  const { nightlyStatus } = await import("../../scripts/ci/nightly-card.mjs");
  const now = Date.parse("2026-12-08T23:00:00Z");
  const run = (extra) => ({ created_at: "2026-12-08T19:00:00Z", status: "completed", conclusion: "success", ...extra });
  assert.deepEqual(nightlyStatus({ run: run(), cmsCron: "success", now }), { red: false, note: "" });
  assert.equal(nightlyStatus({ run: run(), cmsCron: "failure", now }).red, true);
  assert.equal(nightlyStatus({ run: run({ conclusion: "failure" }), cmsCron: "success", now }).red, true);
  assert.match(nightlyStatus({ run: run({ status: "queued", conclusion: null }), cmsCron: "success", now }).note, /nightly chưa xong \(PC tắt\?\)/);
  assert.match(nightlyStatus({ run: run({ created_at: "2026-12-07T19:00:00Z" }), cmsCron: "success", now }).note, /không có lượt nightly/);
  assert.match(nightlyStatus({ run: undefined, cmsCron: "success", now }).note, /không có lượt nightly/);
});

test("red suites also skip the deploy and content jobs of ci.yml", () => {
  const jobs = ["content-deploy", "deploy-admin", "deploy-demo"].map((name) => ({ name, conclusion: "failure" }));
  assert.deepEqual(redSuites(jobs), []);
});

test("R9: commands green on their rerun are listed as flaky in the card line", async () => {
  const { flakyFrom } = await import("../../scripts/ci/nightly-card.mjs");
  const runUrl = "https://github.com/o/r/actions/runs/1";
  const flaky = flakyFrom([
    { message: "flaky: adv-grid: node tests/site/masonry-live-layout.e2e.mjs" },
    { message: "Node.js 20 actions are deprecated." },
  ]);
  assert.deepEqual(flaky, ["adv-grid: node tests/site/masonry-live-layout.e2e.mjs"]);
  assert.equal(runLine({ date: "2026-12-13", failed: ["adv-grid", "media"], flaky, runUrl }),
    `2026-12-13: đỏ 2 suite (adv-grid, media); chập chờn (đỏ rồi xanh khi chạy lại): adv-grid: node tests/site/masonry-live-layout.e2e.mjs - ${runUrl}`);
});
