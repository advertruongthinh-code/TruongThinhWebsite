// runner-slot.ps1 asks pick-repo.mjs which repository gets the next JIT runner (scripts/tooling/pc-ci/README.md "Runner trên PC"):
// the repo whose oldest queued job matches that repo's runner labels. Pure function, then the CLI the slot calls.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { LABELS, pickRepo } from "../../scripts/tooling/pc-ci/pick-repo.mjs";

const W = "advertruongthinh-code/TruongThinhWebsite";
const P = "advertruongthinh-code/PrintWork";
const job = (created_at, labels = ["self-hosted", "tt-pc"], status = "queued") => ({ created_at, labels, status });

test("a queued job in one repo picks that repo; two repos pick the older job", () => {
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z")], [P]: [] }), W);
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:05:00Z")], [P]: [job("2026-12-08T10:01:00Z", ["self-hosted", "tt-pc", "printwork"])] }), P);
});

test("a job whose labels the repo's runner lacks is skipped (ubuntu-latest, or printwork in the website repo)", () => {
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z", ["ubuntu-latest"])] }), null);
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z", ["self-hosted", "tt-pc", "printwork"])] }), null);
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z", ["SELF-HOSTED", "TT-PC"])] }), W, "labels compare without case");
});

test("a queued job inside an in_progress run counts; jobs not queued do not", () => {
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z", undefined, "in_progress"), job("2026-12-08T10:02:00Z")] }), W);
  assert.equal(pickRepo({ [W]: [job("2026-12-08T10:00:00Z", undefined, "completed")] }), null);
});

test("no job: null; the CLI then names the website, and prints the JIT labels after a tab", () => {
  assert.equal(pickRepo({}), null);
  const cli = (input) => spawnSync(process.execPath, ["scripts/tooling/pc-ci/pick-repo.mjs"], { input: JSON.stringify(input), encoding: "utf8" });
  assert.equal(cli({}).stdout, `${W}\t["self-hosted","tt-pc"]\n`);
  assert.equal(cli({ [P]: [job("2026-12-08T10:00:00Z", ["self-hosted", "tt-pc", "printwork"])] }).stdout, `${P}\t["self-hosted","tt-pc","printwork"]\n`);
  assert.deepEqual(LABELS[P], ["self-hosted", "tt-pc", "printwork"]);
});
