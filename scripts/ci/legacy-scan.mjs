// Legacy pattern gate (docs/designs/shared/ci-test-suites.md R17): runs the pinned Modern Web Guidance CLI `legacy-scan --json`
// once on src/site and blocks a finding in a file the PR changed, unless the finding line or the line above carries
// `legacy-scan-exempt <ruleId>: <reason>`. Findings in unchanged files are reported, not blocking. The CLI version comes
// from scripts/tooling/pins/package.json; telemetry is off. The Baseline target in .mwgrc steers the guides, not the scan rules.
// node scripts/ci/legacy-scan.mjs [--base <ref>] [--install]   (CI: --base HEAD^1 --install; local default origin/main)
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCAN_DIR = "src/site";
const PACKAGE = "modern-web-guidance";
export const EXEMPT = /legacy-scan-exempt\s+([\w./-]+):(.*)$/;

// One finding per entry with a repository path; the CLI reports paths relative to the scanned folder.
export function flatten(report, dir = SCAN_DIR) {
  return report.guides.flatMap((guide) => guide.rules.flatMap((rule) => rule.findings.map((finding) => ({
    guideId: guide.guideId,
    ruleId: rule.ruleId,
    file: path.posix.join(dir, finding.file.split(path.sep).join("/")),
    line: finding.line,
    message: finding.message,
  }))));
}

// Reason of an exemption for this finding's rule on its line or the line above, without the comment closer; "" if none.
export function exemption(lines, finding) {
  for (const text of [lines[finding.line - 1], lines[finding.line - 2]]) {
    const match = text?.match(EXEMPT);
    const reason = match?.[2].replace(/\s*(?:\*\/|-->)\s*$/, "").trim();
    if (match?.[1] === finding.ruleId && reason) return reason;
  }
  return "";
}

// readLines(file) returns the file's lines; changed holds repository paths the PR added or modified.
export function evaluate(findings, changed, readLines) {
  const touched = new Set(changed);
  const result = { blocking: [], exempt: [], reported: [] };
  for (const finding of findings) {
    const reason = exemption(readLines(finding.file), finding);
    if (reason) result.exempt.push({ ...finding, reason });
    else result[touched.has(finding.file) ? "blocking" : "reported"].push(finding);
  }
  return result;
}

const git = (cwd, ...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8" }).trim();

// The pinned CLI entry: this checkout's .tooling/node, then the main checkout's (a worktree shares it), else install.
function cliEntry(cwd, install) {
  const pin = JSON.parse(readFileSync(path.join(cwd, "scripts/tooling/pins/package.json"), "utf8")).dependencies[PACKAGE];
  // It goes through a shell on Windows below.
  if (!/^\d+\.\d+\.\d+$/.test(pin)) throw new Error(`${PACKAGE}: "${pin}" is not an exact version`);
  const main = path.dirname(git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"));
  const pkgDir = (root) => path.join(root, ".tooling", "node", "node_modules", PACKAGE);
  const version = (root) => existsSync(path.join(pkgDir(root), "package.json")) && JSON.parse(readFileSync(path.join(pkgDir(root), "package.json"), "utf8")).version;
  let root = [cwd, main].find((dir) => version(dir) === pin);
  if (!root && install) {
    const prefix = path.join(cwd, ".tooling", "node");
    mkdirSync(prefix, { recursive: true });
    execFileSync("npm", ["install", "--prefix", prefix, "--no-audit", "--no-fund", "--no-save", "--ignore-scripts", `${PACKAGE}@${pin}`],
      { stdio: "inherit", shell: process.platform === "win32" });
    root = cwd;
  }
  if (!root) throw new Error(`${PACKAGE}@${pin} is not in .tooling/node; run node scripts/tooling/setup.mjs or pass --install`);
  return path.join(pkgDir(root), "skills", PACKAGE, "modern-web.mjs");
}

export function scan(cwd, entry) {
  const run = spawnSync(process.execPath, [entry, "legacy-scan", SCAN_DIR, "--json"],
    { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, DISABLE_TELEMETRY: "1" } });
  // A failed or unreadable scan is a broken tool, never a pass.
  if (run.status !== 0) throw new Error(`legacy-scan exited ${run.status}: ${run.error?.message ?? run.stderr.trim()}`);
  return JSON.parse(run.stdout);
}

const show = (finding) => `${finding.file}:${finding.line} [${finding.ruleId}] ${finding.message} (guide: ${finding.guideId})`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "origin/main";
  const cwd = process.cwd();
  const changed = git(cwd, "diff", "--name-only", "--diff-filter=d", `${base}...HEAD`, "--", SCAN_DIR).split("\n").filter(Boolean);
  if (!changed.length) {
    console.log(`legacy-scan: no file under ${SCAN_DIR}/ changed, skipped`);
    process.exit(0);
  }
  try {
    const report = scan(cwd, cliEntry(cwd, args.includes("--install")));
    const { blocking, exempt, reported } = evaluate(flatten(report), changed, (file) => readFileSync(path.join(cwd, file), "utf8").split(/\r?\n/));
    console.log(`legacy-scan: ${report.scannedFileCount} files, ${report.activeRuleCount} rules; ${changed.length} changed files`);
    for (const finding of reported) console.log(`report (file unchanged): ${show(finding)}`);
    for (const finding of exempt) console.log(`exempt: ${show(finding)} -- ${finding.reason}`);
    for (const finding of blocking) console.error(`FAIL: ${show(finding)}`);
    if (blocking.length) {
      console.error(`\nFix with the guide (modern-web-guidance retrieve <guide>) or add \`legacy-scan-exempt <ruleId>: <reason>\` on the line or the line above.`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`legacy-scan blocked: ${error.message}`);
    process.exit(1);
  }
}
