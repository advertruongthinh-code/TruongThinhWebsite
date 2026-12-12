// Real-phone runs (DEVICE_CDP) cover both screen orientations: lock each one through adb, wait until the page viewport
// follows, and always put the phone's rotation settings back (normal exit, error, Ctrl+C, SIGTERM).
// Measure scripts call orientationPass() first: it re-runs the script once per orientation and prefixes each output line.
// Scripts that keep state across orientations call lockOrientation() and waitForOrientation() themselves.
import { execFileSync, spawn } from "node:child_process";
import process from "node:process";
import readline from "node:readline";

export const ORIENTATIONS = ["portrait", "landscape"];
const SETTINGS = ["accelerometer_rotation", "user_rotation"];
// adb reads ANDROID_SERIAL itself when more than one phone is plugged in.
const adb = (args) => execFileSync(process.env.ANDROID_ADB || "adb", args, { encoding: "utf8" }).trim();
let saved = null;

export function restoreOrientation() {
  if (!saved) return;
  const { exec, values } = saved;
  saved = null;
  // `settings get` prints "null" for a setting never written: delete it rather than store the text "null".
  for (const [name, value] of values) exec(["shell", "settings", ...(value === "null" ? ["delete", "system", name] : ["put", "system", name, value])]);
}

const interrupted = (code) => () => { restoreOrientation(); process.exit(code); };

export function lockOrientation(orientation, { exec = adb } = {}) {
  if (!ORIENTATIONS.includes(orientation)) throw new Error(`unknown orientation ${orientation}`);
  if (!saved) {
    saved = { exec, values: SETTINGS.map((name) => [name, exec(["shell", "settings", "get", "system", name])]) };
    if (!process.listeners("exit").includes(restoreOrientation)) {
      process.on("exit", restoreOrientation);
      process.once("SIGINT", interrupted(130));
      process.once("SIGTERM", interrupted(143));
    }
  }
  exec(["shell", "settings", "put", "system", "accelerometer_rotation", "0"]);
  exec(["shell", "settings", "put", "system", "user_rotation", orientation === "landscape" ? "1" : "0"]);
}

// Waits on `target` (a page), or on a short-lived tab when given a browser context.
export async function waitForOrientation(target, orientation, { timeout = 15_000 } = {}) {
  const page = target.newPage ? await target.newPage() : target;
  try {
    await page.waitForFunction((landscape) => (innerWidth > innerHeight) === landscape, orientation === "landscape", { timeout });
  } catch {
    throw new Error(`screen did not turn ${orientation} within ${timeout} ms: keep the phone unlocked with Chrome in front`);
  } finally {
    if (page !== target) await page.close();
  }
}

const rerun = (orientation) => new Promise((resolve) => {
  const child = spawn(process.execPath, process.argv.slice(1), { env: { ...process.env, DEVICE_ORIENTATION: orientation }, stdio: ["inherit", "pipe", "pipe"] });
  const prefix = (from, to) => readline.createInterface({ input: from }).on("line", (line) => to.write(`[${orientation}] ${line}\n`));
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on("close", (code) => resolve(code ?? 1));
});

// Without DEVICE_CDP: returns null (emulated run). In a re-run: returns its orientation. Otherwise runs the script once per
// orientation and exits with the first failing code, so the code after this call only runs in a re-run.
/** @param {{ exec?: (args: string[]) => string, run?: (orientation: string) => Promise<number>, exit?: (code: number) => unknown }} [options] */
export async function orientationPass({ exec = adb, run = rerun, exit = process.exit } = {}) {
  if (!process.env.DEVICE_CDP) return null;
  if (process.env.DEVICE_ORIENTATION) return process.env.DEVICE_ORIENTATION;
  let code = 0;
  for (const orientation of ORIENTATIONS) {
    lockOrientation(orientation, { exec });
    const result = await run(orientation);
    code ||= result;
  }
  restoreOrientation();
  return exit(code);
}
