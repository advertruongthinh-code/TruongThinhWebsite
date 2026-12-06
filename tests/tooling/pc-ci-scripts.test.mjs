// The PC runner scripts (docs/operations/pc-ci.md "Runner trên PC") are only parsed here, never run: they register runners,
// create WSL distros and read DPAPI tokens. PowerShell files must parse; shell files must pass bash -n (Linux CI only, so a
// Windows run never reaches WSL). Pure rules they share are tested in pick-repo.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const DIR = "scripts/tooling/pc-ci";
const files = readdirSync(DIR);
const has = (cmd) => spawnSync(cmd, ["--version"], { encoding: "utf8" }).status === 0;

test("the runner script set is complete", () => {
  for (const name of ["install-tasks.ps1", "build-image.ps1", "provision.sh", "reset.sh", "runner-slot.ps1", "merge-gate.ps1",
    "store-token.ps1", "check-token.ps1", "pc-ci.psm1", "pick-repo.mjs"]) assert.ok(files.includes(name), name);
});

test("every PowerShell file parses", { skip: !has("pwsh") && "pwsh not installed" }, () => {
  for (const name of files.filter((f) => /\.ps[m]?1$/.test(f))) {
    const script = `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${DIR}/${name}', [ref]$null, [ref]$e); if ($e) { $e | ForEach-Object { $_.ToString() }; exit 1 }`;
    const run = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8" });
    assert.equal(run.status, 0, `${name}: ${run.stdout}${run.stderr}`);
  }
});

test("every shell file passes bash -n", { skip: process.platform === "win32" && "bash on Windows is WSL" }, () => {
  for (const name of files.filter((f) => f.endsWith(".sh"))) {
    const run = spawnSync("bash", ["-n", `${DIR}/${name}`], { encoding: "utf8" });
    assert.equal(run.status, 0, `${name}: ${run.stderr}`);
  }
});

// The owner stores tokens with ConvertFrom-SecureString (DPAPI, no key): store-token.ps1 writes that format from stdin and
// Read-PcToken (pc-ci.psm1) reads it back. Windows only (DPAPI); a fake value in a temporary folder.
test("store-token.ps1 and Read-PcToken round-trip a DPAPI SecureString blob", { skip: process.platform !== "win32" && "DPAPI is Windows only" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-token-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const stored = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", `${DIR}/store-token.ps1`, "-Name", "tt-pc-gate", "-Dir", dir], { input: "fake-value-123\n", encoding: "utf8" });
  assert.equal(stored.status, 0, stored.stderr);
  const blob = readFileSync(join(dir, "tt-pc-gate.dpapi"), "utf8");
  assert.doesNotMatch(blob, /fake-value/, "never plain text on disk");
  const read = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command",
    `Import-Module ./${DIR}/pc-ci.psm1; (Read-PcToken -Name tt-pc-gate -Dir '${dir}') -eq 'fake-value-123'`], { encoding: "utf8" });
  assert.equal(read.stdout.trim(), "True", read.stderr);
  // The owner's own command (ConvertFrom-SecureString | Set-Content) gives a file Read-PcToken reads the same way.
  const owner = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command",
    `ConvertTo-SecureString 'owner-456' -AsPlainText -Force | ConvertFrom-SecureString | Set-Content '${join(dir, "tt-pc-runner.dpapi")}'; Import-Module ./${DIR}/pc-ci.psm1; Read-PcToken -Name tt-pc-runner -Dir '${dir}'`], { encoding: "utf8" });
  assert.equal(owner.stdout.trim(), "owner-456", owner.stderr);
});