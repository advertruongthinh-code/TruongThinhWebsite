// The PC runner scripts (scripts/tooling/pc-ci/README.md "Runner trên PC") are mostly only parsed here, never run: they register
// runners, create Windows users and read DPAPI tokens. PowerShell files must parse; check-isolation.ps1 runs as the current
// user against temporary folders. Pure rules they share are tested in pick-repo.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const DIR = "scripts/tooling/pc-ci";
const files = readdirSync(DIR);
const has = (cmd) => spawnSync(cmd, ["--version"], { encoding: "utf8" }).status === 0;

test("the runner script set is complete", () => {
  for (const name of ["install-tasks.ps1", "new-ci-user.ps1", "build-runtime.ps1", "check-isolation.ps1", "runner-slot.ps1",
    "merge-gate.ps1", "store-token.ps1", "check-token.ps1", "pc-ci.psm1", "pick-repo.mjs", "pick-job.mjs", "register-tasks.ps1",
    "start-limited.ps1"]) assert.ok(files.includes(name), name);
});

test("every PowerShell file parses", { skip: !has("pwsh") && "pwsh not installed" }, () => {
  for (const name of files.filter((f) => /\.ps[m]?1$/.test(f))) {
    const script = `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${DIR}/${name}', [ref]$null, [ref]$e); if ($e) { $e | ForEach-Object { $_.ToString() }; exit 1 }`;
    const run = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8" });
    assert.equal(run.status, 0, `${name}: ${run.stdout}${run.stderr}`);
  }
});

// check-isolation.ps1 is the gate before every job: a folder the job can list or write in -Denied is a breach (exit 1),
// a missing folder is not, and its own -Allowed slot must take a file.
test("check-isolation.ps1 reports a readable denied folder and passes when only the slot is reachable", { skip: !has("pwsh") && "pwsh not installed" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-iso-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const slot = join(dir, "slot1");
  const open = join(dir, "open");
  mkdirSync(slot);
  mkdirSync(open);
  writeFileSync(join(open, "secret.txt"), "x");
  const check = (denied, options = []) => spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", `${DIR}/check-isolation.ps1`, "-Allowed", slot, ...options, "-Denied", ...denied], { encoding: "utf8" });
  const breach = check([join(dir, "missing first"), open, join(dir, "missing last")]);
  assert.equal(breach.status, 1, breach.stdout + breach.stderr);
  assert.match(breach.stdout, /can list .*open/);
  assert.match(breach.stdout, /can write in .*open/);
  assert.doesNotMatch(breach.stdout, /secret.txt|^x$/m, "never prints file names or contents");
  mkdirSync(join(open, "runner"));
  const writable = check([join(dir, "missing")], ["-ReadOnly", open]);
  assert.equal(writable.status, 1);
  assert.match(writable.stdout, /can write in .*open/);
  assert.match(writable.stdout, /can write in .*runner/);
  assert.match(writable.stdout, /cannot list .*ms-playwright/);
  assert.doesNotMatch(writable.stdout, /can list .*open/);
  const clean = check([join(dir, "missing"), join(dir, "also missing")]);
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  assert.match(clean.stdout, /isolation: ok/);
});

test("CheckOnly stops before credentials or registration when the runtime is missing and preserves the slot", { skip: !has("pwsh") && "pwsh not installed" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-slot-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const slot = join(dir, "slot1");
  mkdirSync(slot);
  writeFileSync(join(slot, "keep"), "existing");
  const run = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", `${DIR}/runner-slot.ps1`, "-Slot", "1", "-CheckOnly"], {
    encoding: "utf8", timeout: 15000, env: { ...process.env, TT_CI_DIR: dir },
  });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stderr, /No runner in/);
  assert.deepEqual(readdirSync(slot), ["keep"]);
});

// The owner chose a standing runner on his own account (2026-12-12): the installer schedules only the serve loop, never
// elevated, and the loop asks pick-job.mjs before it registers a runner for a job's own label.
test("slots require an explicit mode and the installer schedules only the non-elevated serve loop", () => {
  const register = readFileSync(join(DIR, "register-tasks.ps1"), "utf8");
  assert.doesNotMatch(register, /RunLevel Highest|Register-ScheduledTask .*TT CI slot/i);
  assert.match(register, /Register-ScheduledTask -Force -TaskName "TT CI runner \$n" -Action \(& \$action 'runner-slot\.ps1' "-Slot \$n -CurrentUser -Serve"\)/);
  assert.match(register, /foreach \(\$n in 1\.\.\$Slots\)/);
  // No window on the owner's desktop (2026-12-12): every task runs in session 0 as S4U, and each action starts its script
  // through start-limited.ps1, because S4U gets the full administrator token.
  assert.match(register, /-LogonType S4U -RunLevel Limited/);
  assert.equal((register.match(/Register-ScheduledTask /g) ?? []).length, (register.match(/-Principal \$principal/g) ?? []).length);
  assert.match(register, /-Execute \$Pwsh -Argument "-NoProfile -NonInteractive -File `"\$limited`" -Script \$file/);
  const limited = readFileSync(join(DIR, "start-limited.ps1"), "utf8");
  assert.match(limited, /SaferLevelNormalUser = 0x20000/);
  assert.match(limited, /"S-1-16-8192"/);
  const installer = readFileSync(join(DIR, "install-tasks.ps1"), "utf8");
  assert.doesNotMatch(installer, /Register-ScheduledTask|conhost/);
  assert.match(installer, /Start-Process -FilePath \$pwsh -Verb RunAs .*register-tasks\.ps1/s);
  const script = readFileSync(join(DIR, "runner-slot.ps1"), "utf8");
  assert.doesNotMatch(script, /Stop-SlotProcesses|Remove-OfflineRunners/);
  assert.match(script, /if \(\$Serve -and \(\$CheckOnly -or -not \$CurrentUser\)\) \{ throw/);
  assert.match(script, /\| node \$pick/);
  // Parallel slots: a job is claimed with a file only one loop can create, and the claimed ids go to pick-job.mjs.
  assert.match(script, /\[IO\.FileMode\]::CreateNew/);
  assert.match(script, /Get-ServeQueue \$repo @\(Get-Claims\)/);
  assert.match(script, /labels = @\(\$Job\.label\)/);
});

test("-Serve without -CurrentUser stops before touching the slot", { skip: !has("pwsh") && "pwsh not installed" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-serve-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "slot1"));
  const run = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", `${DIR}/runner-slot.ps1`, "-Slot", "1", "-CheckOnly", "-Serve"], {
    encoding: "utf8", timeout: 10000, env: { ...process.env, TT_CI_DIR: dir },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /use -CurrentUser -Serve/);
  assert.deepEqual(readdirSync(join(dir, "slot1")), []);
});

test("a bare slot invocation stops before touching existing files", { skip: !has("pwsh") && "pwsh not installed" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-no-mode-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const slot = join(dir, "slot1");
  mkdirSync(slot);
  writeFileSync(join(slot, "keep"), "existing");
  const run = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", `${DIR}/runner-slot.ps1`, "-Slot", "1"], {
    encoding: "utf8", timeout: 10000, env: { ...process.env, TT_CI_DIR: dir },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Specify -CheckOnly or -CurrentUser -Serve/);
  assert.deepEqual(readdirSync(slot), ["keep"]);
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