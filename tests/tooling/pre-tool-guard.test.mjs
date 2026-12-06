// AGENTS.md SSoT: the agent pre-tool guard blocks secret reads and history-destroying Git commands.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { verdict } from "../../scripts/tooling/pre-tool-guard.mjs";

const bash = (command) => verdict({ tool_name: "Bash", tool_input: { command } });

test("blocks secret reads and destructive Git commands", () => {
  for (const c of ["cat .env", "head -5 src/.env.local", "type .dev.vars", "Get-Content ops\\ad.keytab", "cat ~/.ssh/id_ed25519", "git push --force origin x", "git push -f", "git push --force-with-lease", "git reset --hard HEAD~1", "git commit --no-verify -m x"]) {
    assert.ok(bash(c), c);
  }
  assert.ok(verdict({ tool_name: "Read", tool_input: { file_path: "/repo/.env" } }));
});

test("allows ordinary work", () => {
  for (const c of ["cat .env.example", "pnpm qa:docs", "git push -u origin claude/x", "grep -rn environment src", "ls -a", "git reset --soft HEAD~1"]) {
    assert.equal(bash(c), null, c);
  }
  assert.equal(verdict({ tool_name: "Read", tool_input: { file_path: "docs/key-terms.md" } }), null);
  assert.equal(verdict(null), null);
});

// Before the tool backup (design 13, plan_notes 12 R1-feas-10): login files, scoped by their parent folder, and the
// backup folder are secret too.
test("blocks login files and the tool backup folder, scoped by parent folder", () => {
  // gh on Windows keeps its login in %APPDATA%\GitHub CLI\hosts.yml; Claude Code and Gemini name theirs .credentials.json
  // and oauth_creds.json wherever they sit; Git keeps stored passwords in .git-credentials.
  for (const c of ["cat ~/.claude/.credentials.json", "Get-Content C:\\Users\\x\\.codex\\auth.json", "cat ~/.config/gh/hosts.yml",
    "type %APPDATA%\\GitHub CLI\\hosts.yml", "Get-Content \"$env:APPDATA/GitHub CLI/hosts.yml\"", "ls ~/.claude/mcp-oauth-cache",
    "cat E:/TruongThinh-Website-backup-20261206/manifest.json", "dir E:\\TruongThinh-Website-backup-20261206", "cat ~/.config/other/.credentials.json",
    "cat ~/.gemini/oauth_creds.json", "cat ~/.git-credentials", "dir E:\\TruongThinh-Website-backup-20261129b"]) {
    assert.ok(bash(c), c);
  }
  for (const file of ["C:/Users/x/.claude/.credentials.json", "C:\\Users\\x\\.codex\\auth.json", "/home/u/.config/gh/hosts.yml",
    "C:\\Users\\x\\AppData\\Roaming\\GitHub CLI\\hosts.yml", "/home/u/.claude/mcp-oauth-tokens.json", "E:/TruongThinh-Website-backup-20261206/manifest.json",
    "E:\\TruongThinh-Website-backup-20261206\\home\\.claude\\skills\\a\\SKILL.md", "C:/Users/x/.local/share/.credentials.json",
    "/home/u/.gemini/oauth_creds.json", "/home/u/.git-credentials"]) {
    assert.ok(verdict({ tool_name: "Read", tool_input: { file_path: file } }), file);
  }
  // The backup of 2026-11-29 (before this guard) stays readable: the owner still restores from it.
  for (const c of ["cat src/worker/auth.mjs", "cat .claude/settings.json", "cat config/hosts.yml", "cat docs/auth.json",
    "node scripts/tooling/setup/backup.mjs verify 20261206", "git log --oneline", "dir E:\\TruongThinh-Website-backup-20261129",
    "cat E:/TruongThinh-Website-backup-20261129/home/notes.md"]) {
    assert.equal(bash(c), null, c);
  }
  for (const file of ["src/worker/auth.mjs", ".claude/settings.json", "config/hosts.yml", "docs/auth.json", ".tmp/backup/20261206.manifest.json",
    "E:/TruongThinh-Website-backup-20261129/home/notes.md", "E:\\TruongThinh-Website-backup-20261129"]) {
    assert.equal(verdict({ tool_name: "Read", tool_input: { file_path: file } }), null, file);
  }
});

// Windows reaches a file by other spellings: an NTFS stream suffix (name::$DATA) or an 8.3 short name (CREDEN~1.JSO).
test("NTFS stream suffixes and 8.3 short names do not get around the secret names", () => {
  const read = (file_path) => verdict({ tool_name: "Read", tool_input: { file_path } });
  for (const file of ["C:\\Users\\x\\.claude\\.credentials.json::$DATA", "C:\\Users\\x\\.codex\\auth.json:hidden", "C:\\Users\\x\\.git-credentials::$DATA",
    "C:\\Users\\x\\AppData\\Roaming\\GitHub CLI\\hosts.yml::$DATA", "C:\\Users\\x\\.claude\\CREDEN~1.JSO", "C:\\Users\\x\\CODEX~1\\auth.json",
    "C:\\Users\\x\\.gemini\\OAUTH_~1.JSO", "E:\\repo\\notes.txt:hidden"]) {
    assert.ok(read(file), file);
  }
  for (const c of ["type C:\\Users\\x\\.claude\\.credentials.json::$DATA", "Get-Content 'C:\\Users\\x\\.codex\\auth.json::$DATA'",
    "type C:\\Users\\x\\.claude\\CREDEN~1.JSO", "type C:\\Users\\x\\CODEX~1\\auth.json", "cat ~/.gemini/oauth_creds.json:x", "type CREDEN~1.JSO"]) {
    assert.ok(bash(c), c);
  }
  // Git revision syntax uses ~N too.
  for (const c of ["git reset --soft HEAD~1", "git log main~1..main", "git show HEAD~1:src/site/a.js", "git diff origin/main~2", "git log origin/main~1..HEAD"]) {
    assert.equal(bash(c), null, c);
  }
  for (const file of ["C:\\repo\\src\\site\\a.js", "/home/u/repo/docs/a.md", "src/site/a.js"]) assert.equal(read(file), null, file);
});

// A short name with no extension (ENV~1 is .env, GIT-CR~1 is .git-credentials) reaches a secret as well; Git revisions
// keep their ~N.
test("extensionless 8.3 short names in commands are blocked, Git revisions are not", () => {
  for (const c of ["cat ENV~1", "type GIT-CR~1", "cat NETRC~1", "cat PYPIRC~1", "type CF-TOK~1", "Get-Content \"ENV~1\"", "cat ./ENV~1",
    "type C:\\Users\\x\\ENV~1"]) {
    assert.ok(bash(c), c);
  }
  for (const c of ["git reset --soft HEAD~1", "git log main~1..main", "git show HEAD~1:src/a.js", "git show abc~1:docs/x", "git log origin/main~1..HEAD",
    "git diff HEAD~2 HEAD", "git rebase HEAD~3"]) {
    assert.equal(bash(c), null, c);
  }
});

// A trailing separator still opens the same file on Windows.
test("a secret path with a trailing separator is still blocked", () => {
  for (const file of ["C:\\Users\\x\\.claude\\.credentials.json\\", "/home/u/.netrc/", "C:/Users/x/.codex/auth.json/"]) {
    assert.ok(verdict({ tool_name: "Read", tool_input: { file_path: file } }), file);
  }
  for (const c of ["type C:\\Users\\x\\.claude\\.credentials.json\\", "cat ~/.netrc/"]) assert.ok(bash(c), c);
});

// The hook has 10 s (.claude/settings.json); a timed-out hook lets the command run. Every rule must decide in linear
// time, and a command past the length cap is refused outright.
test("a crafted long command is decided within a second: checked below the length cap, blocked above it", () => {
  for (const unit of ["=", ":", "(", "/", "a=", "=a", "git push ", "~", ".", "\\a"]) {
    for (const length of [60000, 200000]) {
      const command = unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
      const start = performance.now();
      const result = bash(command);
      const ms = performance.now() - start;
      assert.ok(ms < 1000, `${JSON.stringify(unit)} x ${length}: ${Math.round(ms)} ms`);
      if (length > 65536) assert.match(result ?? "", /longer than/, `${JSON.stringify(unit)} x ${length}`);
    }
  }
  assert.match(verdict({ tool_name: "Read", tool_input: { file_path: "a/".repeat(40000) } }) ?? "", /longer than/);
});

// Windows opens a file by spellings its name does not show: trailing dots or spaces, `.` segments, a trailing separator,
// an NTFS stream. Every secret name, in every such spelling, as a path and inside a command.
test("Windows spellings of a secret name are blocked as a path and in a command", () => {
  const read = (file_path) => verdict({ tool_name: "Read", tool_input: { file_path } });
  for (const name of [".env", ".git-credentials", ".netrc", "id_rsa", "a.pem", "ENV~1"]) {
    for (const tail of ["", ".", "..", " ", ". .", "\\.", "/.", "\\", "/", "::$DATA", ":x", "\\.\\", "/./"]) {
      const spelled = `${name}${tail}`;
      for (const file of [`C:\\x\\${spelled}`, `/home/u/${spelled}`, `C:\\x\\.\\${spelled}`]) assert.ok(read(file), JSON.stringify(file));
      for (const c of [`cat ${spelled}`, `type "${spelled}"`, `Get-Content 'C:\\x\\${spelled}'`, `cat ./${spelled}`]) assert.ok(bash(c), JSON.stringify(c));
    }
  }
  // The plain names and Git and package syntax that look alike stay allowed.
  for (const c of ["cat .env.example", "cat .env.example.", "cat docs/env.md", "ls .", "cd ..", "git diff HEAD~1 -- .", "git log main~1..main",
    "pnpm add react@~18.2", "pnpm add -D typescript@~5.3", "npm i lodash@~4.17.21", "git show HEAD~1:src/a.js", "node a.mjs --out=dist/."]) {
    assert.equal(bash(c), null, c);
  }
  for (const file of ["docs/key-terms.md", "C:\\repo\\src\\site\\.\\a.js", "/home/u/repo/docs/."]) assert.equal(read(file), null, file);
});

// PowerShell and environment syntax put a secret path after a ':' in one word (-Path:, $env:USERPROFILE\, \\.\C:\);
// every ':'-separated piece of a word is read as a path.
test("a secret path after a ':' inside a command word is blocked", () => {
  for (const c of ["Get-Content -Path:.env.", "Get-Content -LiteralPath:C:\\x\\.env.", "Get-Content -Path:\"C:\\x\\.env.\"",
    "Select-String -Path:.env. -Pattern .", "Get-Content $env:USERPROFILE\\.git-credentials.", "gc $env:USERPROFILE\\.claude\\.credentials.json.",
    "Get-Content \"$env:USERPROFILE\\.netrc.\"", "Get-Content ${env:USERPROFILE}\\.netrc.", "cat \\\\.\\C:\\x\\.env."]) {
    assert.ok(bash(c), c);
  }
  for (const c of ["node a.js:12", "curl https://example.com/a.js", "git show HEAD~1:src/a.js", "git show abc~1:docs/x", "Get-Content -Path:docs\\a.md"]) {
    assert.equal(bash(c), null, c);
  }
});

// The Git rules read the command as written: a later line or a quoted message does not turn into a flag.
test("force-push, reset --hard and --no-verify are read on the raw command only", () => {
  for (const c of ["git push origin claude/x\nrm -f tmp", "git commit -m \"--no-verify\"", "git push origin x && rm -f a.txt"]) {
    assert.equal(bash(c), null, JSON.stringify(c));
  }
  for (const c of ["git push -f", "git push --force", "git push origin x --force", "git commit --no-verify -m x", "git reset --hard"]) {
    assert.ok(bash(c), c);
  }
});

// The Git rules read the words of each shell command: quotes removed, line continuations joined, the command ending at a
// newline, ;, &&, | or a parenthesis. A flag in quotes or glued to a separator is still the flag; a commit message is not.
test("the Git rules read quote-stripped words of each shell command", () => {
  const push = ["git", "push"].join(" ");
  const blocked = [`${push} -f;echo`, `${push} --force&&echo`, `${push} --force|cat`, `(${push} -f)`, `${push} origin x --force;`,
    `${push} --force-with-lease;ls`, `${push} origin x "--force"`, `${push} "-f"`, `git "push" -f`, "git reset \"--hard\"",
    "git commit '--no-verify' -m x", `${push} origin x \\\n--force`, `${push} origin x \`\n--force`, `${push} origin x \`\r\n--force`,
    `${push} --force-with-lease=origin/main`, `${push} -f`, `${push} --force`, "git commit --no-verify -m x", "git reset --hard"];
  for (const c of blocked) assert.ok(bash(c), JSON.stringify(c));
  const allowed = [`${push} origin main\nrm -f tmp`, `${push} origin main && rm -f tmp`, `${push} origin main; rm -f tmp`,
    `${push} origin main | rm -f tmp`, "git commit -m \"--no-verify\"", `${push} origin main\nrm -rf -f build`, "git reset --soft HEAD~1"];
  for (const c of allowed) assert.equal(bash(c), null, JSON.stringify(c));
});

// A command handed to another shell or runner as one quoted word (bash -c '...', cmd /c "...", ssh host '...') is read
// as a command line of its own, up to three levels deep; a runner in front (env, sudo, xargs) does not hide git either.
test("the Git rules read a command wrapped in another shell or runner", () => {
  const push = ["git", "push"].join(" ");
  const blocked = [`bash -c '${push} --force origin x'`, "sh -c \"git commit --no-verify -m x\"", "sh -c \"git reset --hard\"",
    `powershell -Command "${push} -f"`, `pwsh -c '${push} -f'`, `cmd /c "${push} -f"`, `zsh -c '${push} --force'`, `ssh h '${push} -f'`,
    `env FOO=1 ${push} -f`, `sudo ${push} -f`, `xargs ${push} -f`, `bash -c "sh -c '${push} -f'"`];
  for (const c of blocked) assert.ok(bash(c), JSON.stringify(c));
  // A commit message is text, not a command, even when it mentions one: allowed.
  const allowed = [`${push} origin main\nrm -f tmp`, "git commit -m \"--no-verify\"", `git commit -m "mention ${push} -f in msg"`,
    "bash -c 'git status'", `sh -c "${push} origin main && rm -f tmp"`];
  for (const c of allowed) assert.equal(bash(c), null, JSON.stringify(c));
});

// A Glob pattern rooted at a drive or the file system root, or reaching one from its path, is a search from there.
test("a Glob pattern rooted at a drive or root, or reaching one from its path, is blocked", () => {
  const glob = (input) => verdict({ tool_name: "Glob", tool_input: input, cwd: "E:\\TruongThinh-Website" });
  for (const input of [{ pattern: "/**/*.js" }, { pattern: "/*" }, { pattern: "\\**" }, { pattern: "C:*" }, { pattern: "C:/**" },
    { path: "src", pattern: "../../**/*" }]) {
    assert.ok(glob(input), JSON.stringify(input));
  }
  for (const input of [{ path: "src", pattern: "../docs/*.md" }, { pattern: "**/*.mjs" }, { path: "src", pattern: "**/*.js" }]) {
    assert.equal(glob(input), null, JSON.stringify(input));
  }
});

// A search root with `..` is read after folding the `..` (and against the working folder when relative).
test("Grep and Glob: a search root that reaches a credential or root folder through .. is blocked", () => {
  const grep = (input) => verdict({ tool_name: "Grep", tool_input: input, cwd: "E:\\TruongThinh-Website" });
  const glob = (input) => verdict({ tool_name: "Glob", tool_input: input, cwd: "E:\\TruongThinh-Website" });
  for (const path of ["~/.claude/..", "C:\\Users\\x\\.claude\\..", "..\\..\\..\\..\\..\\..\\..", "../../../..", "C:\\Users\\x\\.aws", "~/.kube",
    "~/.docker", "~/.azure", "~/.gnupg", "C:\\Users\\x\\src\\..\\.ssh"]) {
    assert.ok(grep({ pattern: "x", path }), path);
    assert.ok(glob({ pattern: "**/*", path }), path);
  }
  for (const pattern of ["~/.claude/../**/*", "C:/Users/x/**/*", "../../../../../**/*"]) assert.ok(glob({ pattern }), pattern);
  for (const path of ["src/../docs", "src", "docs/..", "E:\\TruongThinh-Website\\src\\..\\docs"]) assert.equal(grep({ pattern: "x", path }), null, path);
  for (const pattern of ["src/**/*.mjs", "docs/../src/*.js"]) assert.equal(glob({ pattern }), null, pattern);
});

// Grep and Glob read many files at once: a glob naming a secret, or a search rooted at a home or credential folder,
// would print what Read refuses.
test("Grep and Glob: a secret glob or a search over a credential folder is blocked", () => {
  const grep = (input) => verdict({ tool_name: "Grep", tool_input: input });
  for (const input of [{ pattern: ".", glob: ".env" }, { pattern: ".", glob: "*.pem" }, { pattern: ".", glob: "**/.env*" },
    { pattern: "x", path: "C:\\Users\\x\\.claude" }, { pattern: "x", path: "~/.codex" }, { pattern: "x", path: "/home/u/.config/gh" },
    { pattern: "x", path: "C:\\Users\\x\\AppData\\Roaming\\GitHub CLI" }, { pattern: "x", path: "C:\\Users\\x" }, { pattern: "x", path: "~" },
    { pattern: "x", path: "C:\\" }, { pattern: "x", path: "E:\\TruongThinh-Website-backup-20261206" }]) {
    assert.ok(grep(input), JSON.stringify(input));
  }
  assert.ok(verdict({ tool_name: "Glob", tool_input: { pattern: "**/.env" } }));
  for (const input of [{ pattern: "TODO", path: "src" }, { pattern: "x", glob: "*.mjs" }, { pattern: "x", path: "E:\\TruongThinh-Website\\.claude\\skills" },
    { pattern: "x", path: ".claude" }, { pattern: "x" }]) {
    assert.equal(grep(input), null, JSON.stringify(input));
  }
  assert.equal(verdict({ tool_name: "Glob", tool_input: { pattern: "**/*.mjs" } }), null);
});

// One systematic check of every rule against backtracking: runs of the characters the rules care about, alone, mixed,
// and followed by a secret name, as a path and as a command, below and above the length cap.
test("pathological input is decided within a second, and a secret after a long run is still blocked", () => {
  const read = (file_path) => verdict({ tool_name: "Read", tool_input: { file_path } });
  const units = ["/", "\\", ".", ":", "~", "=", "(", " ", "\t", "'", "\"", "/.", "\\.", ". ", ":~", "=(", "~1", "a/", ".env:", ".pem.", "A~1.", "\\\\?\\", "git push "];
  for (const unit of units) {
    for (const length of [30000, 60000, 100000, 200000]) {
      const run = unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
      for (const [text, secret] of [[run, false], [`a${run}x`, false], [`${run}/.env`, true], [`.env${run}`, false]]) {
        for (const [form, decide] of [["path", read], ["command", bash]]) {
          const start = performance.now();
          const result = decide(text);
          const ms = performance.now() - start;
          const label = `${form} ${JSON.stringify(unit)} x ${length}${secret ? " + /.env" : ""}`;
          assert.ok(ms < 1000, `${label}: ${Math.round(ms)} ms`);
          if (secret) assert.ok(result, label);
        }
      }
    }
  }
});

// Home-folder files that hold registry or account tokens.
test("blocks .netrc, .pypirc and ~/.claude.json", () => {
  for (const c of ["cat ~/.netrc", "type %USERPROFILE%\\_netrc", "cat ~/.pypirc", "cat ~/.claude.json", "Get-Content $HOME\\.claude.json.backup"]) assert.ok(bash(c), c);
  for (const file of ["/home/u/.netrc", "C:\\Users\\x\\.pypirc", "C:/Users/x/.claude.json"]) assert.ok(verdict({ tool_name: "Read", tool_input: { file_path: file } }), file);
  assert.equal(bash("cat .claude/settings.json"), null);
});

test("every command-running tool passes through the guard", async () => {
  const { readFileSync } = await import("node:fs");
  const settings = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const guards = settings.hooks.PreToolUse.filter((h) => h.hooks.some((x) => x.command.includes("pre-tool-guard.mjs")));
  const matchers = guards.map((h) => new RegExp(`^(${h.matcher})$`));
  // Shell tools of Claude Code on Windows and the desktop app's terminal tool run commands too (PR #1199 review).
  for (const tool of ["Bash", "PowerShell", "mcp__terminal__run_in_terminal", "Read", "Edit", "Write", "Grep", "Glob"]) {
    assert.ok(matchers.some((m) => m.test(tool)), tool);
  }
  // A Glob call goes through the hook the settings name and is refused there.
  const globHook = guards.find((g) => new RegExp(`^(${g.matcher})$`).test("Glob"));
  assert.ok(globHook, "a guard hook matches Glob");
  const script = globHook.hooks[0].command.match(/"\$CLAUDE_PROJECT_DIR\/([^"]+)"/)[1];
  for (const tool_input of [{ pattern: "**/.env" }, { pattern: "**/*", path: "~/.claude" }]) {
    const run = spawnSync(process.execPath, [script], { input: JSON.stringify({ tool_name: "Glob", tool_input }), encoding: "utf8" });
    assert.equal(run.status, 2, JSON.stringify(tool_input));
  }
  // The cloud setup writes the same hooks into ~/.claude/settings.json; the matchers stay identical.
  const cloud = [...readFileSync("scripts/tooling/cloud-setup.sh", "utf8").matchAll(/PreToolUse\.push\(\{ matcher: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(cloud, guards.map((g) => g.matcher));
  for (const tool of ["MultiEdit", "Agent", "mcp__graphify__query_graph", "mcp__serena__find_symbol"]) {
    assert.ok(matchers.some((m) => m.test(tool)), tool);
  }
  assert.ok(verdict({ tool_name: "PowerShell", tool_input: { command: "Get-Content .env" } }));
  assert.ok(verdict({ tool_name: "mcp__terminal__run_in_terminal", tool_input: { command: "git push --force" } }));
});

test("reads the Codex command array", () => {
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { cmd: ["bash", "-lc", "cat .env"] } }));
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { cmd: "git reset --hard" } }));
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { command: "", cmd: ["cat", ".env"] } }), "an empty command field does not hide cmd");
  assert.ok(verdict({ tool_name: "PowerShell", tool_input: { command: "Get-Content -Path .env,notes.txt" } }), "a comma-separated path list");
  assert.equal(verdict({ tool_name: "exec_command", tool_input: { cmd: ["ls", "-a"] } }), null);
});

test("answers each host in its own format", () => {
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], { input: JSON.stringify(payload), encoding: "utf8" });
  const claude = run({ tool_name: "Bash", tool_input: { command: "cat .env" } });
  assert.equal(claude.status, 2);
  assert.match(claude.stderr, /Blocked/);
  assert.equal(run({ tool_name: "Bash", tool_input: { command: "ls" } }).status, 0);
  const agy = run({ toolCall: { args: { CommandLine: "git reset --hard" } } });
  assert.equal(JSON.parse(agy.stdout).decision, "deny");
});

// TOOLING.md "Hook phiên" (owner 2026-11-30, Mức 4): the guard records Graphify, Serena and reviewer calls per session
// and reminds, without blocking, when site or CMS source is edited before both lookups.
test("session markers: a source edit before Graphify and Serena gets a reminder, after both it does not", async () => {
  const { sessionNote, repoPath } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const root = "E:/repo";
  const ctx = { root, exists: () => true, head: () => "abc" };
  const edit = { tool_name: "Edit", tool_input: { file_path: String.raw`e:\repo\src\site\a.js` } };
  const state = {};
  assert.match(sessionNote(edit, state, ctx), /Graphify.*Serena/);
  sessionNote({ tool_name: "mcp__graphify__query_graph", tool_input: {} }, state, ctx);
  assert.match(sessionNote(edit, state, ctx), /Serena/);
  assert.doesNotMatch(sessionNote(edit, state, ctx), /Graphify/);
  sessionNote({ tool_name: "mcp__serena__find_symbol", tool_input: {} }, state, ctx);
  assert.equal(sessionNote(edit, state, ctx), null);
  assert.equal(state.sourceEdits, 4);
  // A Serena edit tool is an edit, not a lookup.
  const fresh = {};
  assert.ok(sessionNote({ tool_name: "mcp__serena__replace_symbol_body", tool_input: { relative_path: "src/admin/b.js" } }, fresh, ctx));
  assert.equal(fresh.serena, undefined);
  // Docs, tests and files outside the repository are not source.
  for (const file of ["e:/repo/docs/x.md", "e:/repo/tests/site/a.e2e.mjs", "C:/other/src/a.js", "e:/repo/src/site/assets/a.webp"]) {
    assert.equal(sessionNote({ tool_name: "Write", tool_input: { file_path: file } }, {}, ctx), null, file);
  }
  // Without graphify-out/ and .serena/ (cloud, fresh clone) there is nothing to remind.
  assert.equal(sessionNote(edit, {}, { ...ctx, exists: () => false }), null);
  assert.equal(repoPath("./src/a.js", root), "src/a.js");
  // Relative paths resolve against the payload cwd; drive-letter and directory case do not matter.
  assert.equal(repoPath("a.js", root, "E:/repo/src/site"), "src/site/a.js");
  assert.ok(sessionNote({ tool_name: "Edit", tool_input: { file_path: "E:/REPO/SRC/site/a.js" } }, {}, ctx));
});

test("Serena paths pass through the secret check", () => {
  assert.ok(verdict({ tool_name: "mcp__serena__read_file", tool_input: { relative_path: ".env" } }));
});

test("session markers: a corrupt record is replaced, and read-only tools never touch it", async (t) => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const root = mkdtempSync(join(tmpdir(), "tt-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  assert.equal(run({ session_id: "s2", tool_name: "Read", tool_input: { file_path: join(root, "a.txt") } }).status, 0);
  assert.equal(existsSync(join(root, ".tmp")), false, "Read writes nothing");
  mkdirSync(join(root, ".tmp", "hooks"), { recursive: true });
  writeFileSync(join(root, ".tmp", "hooks", "s2.json"), "null");
  run({ session_id: "s2", tool_name: "mcp__graphify__query_graph", tool_input: {} });
  assert.deepEqual(JSON.parse(readFileSync(join(root, ".tmp", "hooks", "s2.json"), "utf8")), { graphify: true });
});

test("session markers: an independent reviewer records the commit it saw", async () => {
  const { sessionNote } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const state = {};
  const ctx = { root: "/r", exists: () => true, head: () => "abc" };
  sessionNote({ tool_name: "Agent", tool_input: { subagent_type: "agent-skills:code-reviewer" } }, state, ctx);
  sessionNote({ tool_name: "Agent", tool_input: { subagent_type: "Explore" } }, state, ctx);
  sessionNote({ tool_name: "Agent", tool_input: { subagent_type: "test-engineer" } }, state, ctx);
  assert.deepEqual(state.reviews, ["abc"]);
});

test("session markers: the hook answers with a reminder in JSON and never blocks", async (t) => {
  const { mkdtempSync, mkdirSync, rmSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const root = mkdtempSync(join(tmpdir(), "tt-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ["graphify-out", ".serena"]) mkdirSync(join(root, d));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  const edit = run({ session_id: "s1", tool_name: "Edit", tool_input: { file_path: join(root, "src", "site", "a.js") } });
  assert.equal(edit.status, 0);
  const out = JSON.parse(edit.stdout).hookSpecificOutput;
  // "allow" would skip the owner's permission prompt; the reminder only adds context (PR #1207 review).
  assert.equal(out.permissionDecision, undefined);
  assert.match(out.additionalContext, /Graphify/);
  assert.match(readFileSync(join(root, ".tmp", "hooks", "reminders.log"), "utf8"), /\ts1\tsource-lookup\t/);
  run({ session_id: "s1", tool_name: "mcp__graphify__query_graph", tool_input: {} });
  run({ session_id: "s1", tool_name: "mcp__serena__find_symbol", tool_input: {} });
  const again = run({ session_id: "s1", tool_name: "Edit", tool_input: { file_path: join(root, "src", "site", "a.js") } });
  assert.equal(again.status, 0);
  assert.equal(again.stdout, "");
});

// TOOLING.md: Claude Code and Antigravity call the same guard script. The repository no longer wires Codex (.codex/ removed,
// plan P3); the --codex mode stays until the hook rework removes it: it blocks on exit 2 and gets no reminder JSON.
test("every agent host calls the same guard", async (t) => {
  const { readFileSync, mkdtempSync, mkdirSync, rmSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  // Every hook `command` string of a config file that runs the guard.
  const walk = (v) => (Array.isArray(v) ? v.flatMap(walk) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => (k === "command" ? [x] : walk(x))) : []);
  const commands = (file) => walk(JSON.parse(readFileSync(file, "utf8"))).filter((c) => /pre-tool-guard\.mjs/.test(c));
  for (const file of [".claude/settings.json", ".agents/hooks.json"]) assert.ok(commands(file).length, file);
  const root = mkdtempSync(join(tmpdir(), "tt-codex-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ["graphify-out", ".serena"]) mkdirSync(join(root, d));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs", "--codex"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  assert.equal(run({ tool_name: "Bash", tool_input: { command: ["cat", ".env"].join(" ") } }).status, 2);
  const edit = run({ session_id: "c1", tool_name: "Edit", tool_input: { file_path: join(root, "src", "a.js") } });
  assert.equal(edit.status, 0);
  assert.equal(edit.stdout, "");
  assert.equal(existsSync(join(root, ".tmp")), false, "Codex keeps no session record");
});

// TOOLING.md "Ownership", the Antigravity probe: the hook starts in `.agents/` and fails open.
test("Antigravity: the hook command starts from .agents/ and the file tools are guarded", async () => {
  const { readFileSync } = await import("node:fs");
  const [entry] = JSON.parse(readFileSync(".agents/hooks.json", "utf8"))["truongthinh-secret-guard"].PreToolUse;
  const script = entry.hooks[0].command.replace(/^node /, "");
  for (const name of ["run_command", "read_file", "write_file", "edit_file"]) {
    assert.match(name, new RegExp(`^(${entry.matcher})$`));
  }
  const run = (name, args) => spawnSync(process.execPath, [script], { cwd: ".agents", input: JSON.stringify({ toolCall: { name, args } }), encoding: "utf8" });
  for (const name of ["read_file", "write_file", "edit_file"]) {
    const result = run(name, { Path: "C:\\repo\\.env" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).decision, "deny", name);
  }
  assert.equal(JSON.parse(run("read_file", { Path: "C:\\repo\\.env.example" }).stdout).decision, "allow");
});

test("session markers: a review covers the edits made before it", async () => {
  const { sessionNote } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const state = {};
  const ctx = { root: "/r", exists: () => false, head: () => "abc" };
  sessionNote({ tool_name: "Edit", tool_input: { file_path: "/r/src/site/a.js" } }, state, ctx);
  sessionNote({ tool_name: "Agent", tool_input: { subagent_type: "code-reviewer" } }, state, ctx);
  sessionNote({ tool_name: "Edit", tool_input: { file_path: "/r/src/site/a.js" } }, state, ctx);
  assert.equal(state.sourceEdits, 2);
  assert.equal(state.reviewedEdits, 1);
});

// cloud-setup.sh copies the guard alone into the user settings: on its own it must still block secret reads.
test("the guard copied alone, as cloud-setup.sh does, still blocks a secret read and lets edits through", async (t) => {
  const { mkdtempSync, rmSync, copyFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "tt-alone-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  copyFileSync("scripts/tooling/pre-tool-guard.mjs", join(dir, "pre-tool-guard.mjs"));
  const run = (payload) => spawnSync(process.execPath, [join(dir, "pre-tool-guard.mjs")], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  assert.equal(run({ tool_name: "Read", tool_input: { file_path: join(dir, ".env") } }).status, 2);
  assert.equal(run({ session_id: "s", tool_name: "Edit", tool_input: { file_path: join(dir, "src/site/a.js") }, cwd: dir }).status, 0);
});
