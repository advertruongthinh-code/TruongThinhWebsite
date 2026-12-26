// The Graphify watcher (hooks/graphify_hook.py watch, scripts/tooling/README.md#graphify) and the hook tables. The
// watcher test runs the pinned upstream package of this PC (skipped where .tooling has none, as on CI) against a
// throwaway repository, so a version bump that changes the patched names fails here.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import { gitRepo } from "./git-fixture.mjs";
import { mainCheckout } from "../../scripts/tooling/setup/mcp.mjs";

const HOOK_PY = join("scripts", "tooling", "hooks", "graphify_hook.py");

// Graphify and Serena became rules only (#1671): every hook script that Claude Code, Antigravity, Codex or the cloud
// table still names exists, and none of them names the removed nudge hooks.
test("every registered hook script exists", () => {
  const tables = [".claude/settings.json", ".agents/hooks.json", ".codex/hooks.json"].map((f) => readFileSync(f, "utf8"));
  const cloud = readFileSync("scripts/tooling/cloud-setup.sh", "utf8");
  const scripts = [...tables.join("\n").matchAll(/scripts\/tooling\/([\w/.-]+\.mjs)/g), ...cloud.matchAll(/^ {2}\["\w+", [^\n]*?"([\w/.-]+\.mjs)", \d+\],$/gm)].map((m) => m[1]);
  assert.ok(scripts.length >= 10, scripts.join(", "));
  for (const file of new Set(scripts)) assert.ok(existsSync(join("scripts", "tooling", file)), file);
  assert.doesNotMatch(tables.join("\n") + cloud, /graphify-guard|serena-remind/);
});

const main = mainCheckout(process.cwd())?.root ?? process.cwd();
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const current = readJson(join(main, ".tooling", "current.json"));
const graphify = current?.graphifyPython && existsSync(current.graphifyPython) ? current : null;
const noGraphify = graphify ? false : "no pinned Graphify in .tooling (CI)";

// A repository with one module, one Markdown page and a graph built by the pinned Graphify.
function graphRepo(t) {
  const repo = gitRepo(t, "tt-graphify-");
  repo.put(".gitignore", "graphify-out/\n.tooling/\n");
  repo.put(".tooling/current.json", JSON.stringify(graphify));
  repo.put("src/app.mjs", "export function render(items) {\n  return items.map((item) => item.name);\n}\n");
  repo.put("docs/guide.md", "# Guide\n\n## Setup\n\nCall `render` first.\n");
  repo.commit("README.md", "# Repo\n");
  execFileSync(graphify.graphifyExe, ["update", "."], { cwd: repo.dir, env: { ...process.env, PYTHONUTF8: "1" }, stdio: "ignore" });
  return repo;
}

test("the watcher drops events under folders the graph never reads, by path text alone", { skip: noGraphify }, () => {
  const code = `import os, sys; sys.path.insert(0, sys.argv[1]); from graphify_hook import skipped; r = os.path.abspath("repo")
print([skipped(os.path.join(r, *p.split("/")), r) for p in sys.argv[2:]])`;
  const paths = [".claude/worktrees/a/src/app.mjs", "node_modules/x/.gitignore", "src/node_modules/x.mjs", "src/app.mjs", ".gitignore", "docs/node_modules.md"];
  const out = execFileSync(graphify.graphifyPython, ["-c", code, join("scripts", "tooling", "hooks"), ...paths], { encoding: "utf8" });
  assert.equal(out.trim(), "[True, True, True, False, False, False]");
});

test("the watcher rebuilds the graph when only Markdown changes and never leaves needs_update", { skip: noGraphify, timeout: 180000 }, async (t) => {
  const repo = graphRepo(t);
  const flag = join(repo.dir, "graphify-out", "needs_update");
  writeFileSync(flag, "1");
  const watcher = spawn(graphify.graphifyPython, [join(process.cwd(), HOOK_PY), "watch"], { cwd: repo.dir, env: { ...process.env, PYTHONUTF8: "1" }, stdio: "ignore", windowsHide: true });
  // A venv python.exe on Windows starts the real interpreter as a child: stop the whole tree before the folder goes.
  const stop = () => (process.platform === "win32" ? spawnSync("taskkill", ["/T", "/F", "/PID", String(watcher.pid)], { stdio: "ignore" }) : watcher.kill());
  try {
    const labels = () => (readJson(join(repo.dir, "graphify-out", "graph.json"))?.nodes ?? []).filter((n) => String(n.source_file).endsWith("guide.md")).map((n) => n.label);
    for (let i = 0; i < 60 && existsSync(flag); i++) await sleep(500);
    assert.ok(!existsSync(flag), "the start clears needs_update");
    await sleep(4000);
    repo.put("docs/guide.md", "# Guide\n\n## Setup\n\n## Rollback Plan\n");
    for (let i = 0; i < 120 && !labels().includes("Rollback Plan"); i++) await sleep(500);
    assert.ok(labels().includes("Rollback Plan"), labels().join(", "));
    assert.ok(!existsSync(flag));
  } finally {
    stop();
    await sleep(1000);
  }
  const selftest = spawnSync(graphify.graphifyPython, [HOOK_PY, "selftest"], { encoding: "utf8" });
  assert.equal(selftest.status, 0, selftest.stdout);
});
