// The real-phone orientation helper against a fake adb: lock order, restore (also of an unset setting), Ctrl+C, re-run per orientation.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { test } from "node:test";
import { lockOrientation, orientationPass, restoreOrientation, waitForOrientation } from "./device-orientation.mjs";

// Fake adb: `settings get/put/delete system <name>` on an in-memory table; every call is logged.
function fakeAdb(table) {
  const calls = [];
  const exec = (args) => {
    calls.push(args.join(" "));
    const [, , verb, , name, value] = args;
    if (verb === "get") return name in table ? table[name] : "null";
    if (verb === "put") table[name] = value;
    if (verb === "delete") delete table[name];
    return "";
  };
  return { exec, calls, table };
}

test("locks portrait then landscape and restores the saved settings", () => {
  const adb = fakeAdb({ accelerometer_rotation: "1", user_rotation: "3" });
  lockOrientation("portrait", adb);
  assert.deepEqual(adb.table, { accelerometer_rotation: "0", user_rotation: "0" });
  lockOrientation("landscape", adb);
  assert.deepEqual(adb.table, { accelerometer_rotation: "0", user_rotation: "1" });
  restoreOrientation();
  assert.deepEqual(adb.table, { accelerometer_rotation: "1", user_rotation: "3" });
  assert.equal(adb.calls.filter((call) => call.includes(" get ")).length, 2, "settings are read once, before the first lock");
  restoreOrientation();
  assert.equal(adb.calls.length, 8, "a second restore writes nothing");
});

test("a setting that was never written is deleted on restore, not set to the text null", () => {
  const adb = fakeAdb({ accelerometer_rotation: "1" });
  lockOrientation("landscape", adb);
  restoreOrientation();
  assert.deepEqual(adb.table, { accelerometer_rotation: "1" });
  assert.ok(adb.calls.includes("shell settings delete system user_rotation"));
});

test("rejects an unknown orientation before touching the phone", () => {
  const adb = fakeAdb({});
  assert.throws(() => lockOrientation("upside-down", adb), /unknown orientation/);
  assert.deepEqual(adb.calls, []);
});

test("Ctrl+C restores the settings and exits 130", () => {
  const helper = new URL("./device-orientation.mjs", import.meta.url).href;
  const script = `
    import { lockOrientation } from ${JSON.stringify(helper)};
    const table = { accelerometer_rotation: "1", user_rotation: "2" };
    const exec = (args) => { const [, , verb, , name, value] = args; if (verb === "put") table[name] = value; process.stdout.write(args.join(" ") + "\\n"); return verb === "get" ? table[name] : ""; };
    lockOrientation("landscape", { exec });
    process.emit("SIGINT");
    process.stdout.write("still running\\n");`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(result.status, 130, result.stderr);
  const lines = result.stdout.trim().split("\n");
  assert.deepEqual(lines.slice(-2), ["shell settings put system accelerometer_rotation 1", "shell settings put system user_rotation 2"]);
  assert.ok(!result.stdout.includes("still running"));
});

test("waitForOrientation fails with a clear error and closes its own tab", async () => {
  let closed = false;
  const context = { newPage: async () => ({
    waitForFunction: async (fn, landscape) => { assert.equal(landscape, true); throw new Error("Timeout"); },
    close: async () => { closed = true; },
  }) };
  await assert.rejects(waitForOrientation(context, "landscape", { timeout: 10 }), /did not turn landscape within 10 ms/);
  assert.ok(closed);
});

test("orientationPass re-runs once per orientation with the screen locked, then restores and exits", async (t) => {
  const env = { DEVICE_CDP: process.env.DEVICE_CDP, DEVICE_ORIENTATION: process.env.DEVICE_ORIENTATION };
  t.after(() => Object.entries(env).forEach(([key, value]) => (value === undefined ? delete process.env[key] : (process.env[key] = value))));
  delete process.env.DEVICE_ORIENTATION;
  delete process.env.DEVICE_CDP;
  assert.equal(await orientationPass({ exec: () => assert.fail("no adb without DEVICE_CDP") }), null);

  process.env.DEVICE_CDP = "http://127.0.0.1:9223";
  const adb = fakeAdb({ accelerometer_rotation: "1", user_rotation: "0" });
  const runs = [];
  const exitCode = await orientationPass({
    exec: adb.exec,
    run: async (orientation) => { runs.push([orientation, adb.table.user_rotation]); return orientation === "portrait" ? 1 : 0; },
    exit: (code) => code,
  });
  assert.deepEqual(runs, [["portrait", "0"], ["landscape", "1"]], "both orientations run even after a failure");
  assert.equal(exitCode, 1);
  assert.deepEqual(adb.table, { accelerometer_rotation: "1", user_rotation: "0" });

  process.env.DEVICE_ORIENTATION = "landscape";
  assert.equal(await orientationPass({ exec: () => assert.fail("a re-run does not touch adb") }), "landscape");
});
