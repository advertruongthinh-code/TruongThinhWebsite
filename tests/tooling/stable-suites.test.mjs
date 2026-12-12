// Stable suites (scripts/ci/stable-suites.mjs, ci-test-suites R4): a suite blocks ready PRs only after STABLE_NIGHTS green
// nights in a row; running or cancelled nights are no evidence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stableSuites } from "../../scripts/ci/stable-suites.mjs";

const night = (results, status = "completed", conclusion = "failure") => ({
  status, conclusion, jobs: [{ name: "select", conclusion: "success" }, ...Object.entries(results).map(([name, result]) => ({ name, conclusion: result }))],
});

test("a suite green on every one of the last nights is stable; one red night is enough to drop it", () => {
  const runs = [
    night({ route: "success", home: "success", media: "failure" }),
    night({ route: "success", home: "failure", media: "success" }),
    night({ route: "success", home: "success", media: "success" }),
  ];
  assert.deepEqual(stableSuites(runs, ["route", "home", "media", "scroll"], 3), ["route"]);
});

test("fewer finished nights than required means no suite is stable", () => {
  assert.deepEqual(stableSuites([night({ route: "success" }), night({ route: "success" })], ["route"], 3), []);
});

test("a night still running or cancelled as a whole is skipped, not counted", () => {
  const runs = [
    night({ route: "failure" }, "in_progress", null),
    night({ route: "cancelled" }, "completed", "cancelled"),
    night({ route: "success" }), night({ route: "success" }), night({ route: "success" }),
  ];
  assert.deepEqual(stableSuites(runs, ["route"], 3), ["route"]);
});

test("a night whose select job did not pass (runner down, billing) is no evidence", () => {
  const down = { status: "completed", conclusion: "failure", jobs: [{ name: "select", conclusion: "failure" }, { name: "route", conclusion: "failure" }] };
  assert.deepEqual(stableSuites([down, night({ route: "success" }), night({ route: "success" })], ["route"], 2), ["route"]);
});

test("a suite skipped or cancelled in a counted night is not stable", () => {
  const runs = [night({ route: "success" }), night({ route: "cancelled" }), night({ route: "success" })];
  assert.deepEqual(stableSuites(runs, ["route"], 3), []);
});
