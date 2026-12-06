// A throwaway Git repository for hook tests: on main with one commit, a fixed identity, no hooks, and no global Git
// config (a cloud thread sets core.hooksPath globally). Importing this module drops every inherited GIT_* variable:
// inside a Git hook they point at the real repository, and git in a fixture would write there.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];
// An empty file, not os.devNull: Git for Windows cannot read \\.\nul as a config file.
const globalConfig = join(mkdtempSync(join(tmpdir(), "tt-gitconfig-")), "gitconfig");
writeFileSync(globalConfig, "");
process.env.GIT_CONFIG_GLOBAL = globalConfig;
process.on("exit", () => rmSync(dirname(globalConfig), { recursive: true, force: true }));

export function gitRepo(t, prefix = "tt-hooks-repo-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", `core.hooksPath=${join(dir, "no-hooks")}`, ...args],
    { cwd: dir, encoding: "utf8" }).trim();
  const put = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const commit = (file, text, message = file) => {
    put(file, text);
    run("add", "-A");
    run("commit", "-q", "-m", message);
    return run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  commit("README.md", "x\n", "base");
  return { dir, run, put, commit };
}
