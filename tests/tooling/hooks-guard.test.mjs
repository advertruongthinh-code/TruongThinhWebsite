// Session hooks that block a tool call (docs/operations/hooks.md HK1-HK4, HK11, HK12): token printing, Git commands that
// skip hooks or rewrite history, merging without the owner, subagent routing, ultracode without the owner's words and
// memory written in Vietnamese. Every case is a violation or a valid call from plan_notes.md section 6 or a review of
// PR #1253.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { normalizeTool, verdict } from "../../scripts/tooling/pre-tool-guard.mjs";
import { subagentVerdict } from "../../scripts/tooling/hooks/subagent.mjs";
import { ultracodeVerdict } from "../../scripts/tooling/hooks/ultracode.mjs";
import { latestOwnerMessage } from "../../scripts/tooling/hooks/transcript.mjs";
import { memoryVerdict } from "../../scripts/tooling/hooks/memory.mjs";

const routes = JSON.parse(readFileSync("scripts/tooling/routes.json", "utf8"));
/** @param {string} command @param {{ branch?: (dir?: string) => string }} [ctx] */
const shell = (command, ctx) => verdict({ tool_name: "Bash", tool_input: { command } }, ctx);
/** @param {string} name */
const onBranch = (name) => ({ branch: () => name });
/** @param {string} code */
const anchor = (code) => new RegExp(`docs/operations/hooks\\.md#${code}\\b`);
/** @param {string} code @param {string[]} commands @param {string} [branch] */
const blocks = (code, commands, branch = "claude/x") => {
  for (const c of commands) {
    const v = shell(c, onBranch(branch)) ?? "";
    assert.match(v, new RegExp(`^Blocked ${code}\\b`), c);
    assert.match(v, anchor(code), c);
  }
};
/** @param {string[]} commands @param {string} [branch] */
const passes = (commands, branch = "claude/x") => {
  for (const c of commands) assert.equal(shell(c, onBranch(branch)), null, c);
};

test("HK1 blocks printing the GitHub token or a stored credential and allows the plain status", () => {
  blocks("HK1", ["gh auth token", "gh auth status -t", "gh auth status --show-token", "bash -c 'gh auth token'", "gh auth status -at",
    "git credential fill", "git credential get", "gh auth git-credential get", "grep oauth_token hosts.txt", "printenv GH_TOKEN", "printenv GITHUB_TOKEN"]);
  passes(["gh auth status", "gh auth login --help", "gh pr view 1", "printenv PATH"]);
});

test("HK2 reads Git by subcommand: global options, flag order, clusters and abbreviations do not hide a violation", () => {
  blocks("HK2", [
    "git -C ../x reset --hard", "git reset -q --hard", "git reset HEAD~1 --hard", "git --no-pager reset --hard", "git.exe reset --hard",
    "git reset --har", "git push origin +feature", "git push -uf origin x", "git push -fu origin x", "git push --forc origin x",
    "git push --force-with-lease=x origin x", "git push --mirror", "git commit -n -m x", "git commit -nm x",
    "git -c core.hooksPath=/dev/null commit -m x", "git config core.hooksPath /tmp/x", "git config --global core.hooksPath x",
    "git config --unset core.hooksPath", "bash -c 'git -C x reset --hard'", "git commit --no-verify -m x",
    // A shell flag cluster ending in m is no commit message: the wrapped command is still read (pre-commit review).
    "bash -cm 'git push --force origin x'", "bash -cm 'git push --force origin x' git", "sudo -u git bash -cm 'git push --force origin x'",
    // -c key=value keeps its value: the subcommand after it is still read (code review H1).
    "git -c user.email=t push --force origin x", "git -c color.ui=never reset --hard", "git -c user.name=t commit -n -m x",
    // Abbreviations, quoted -c, config from the environment, config keys that change push or hide commands (security M1, H1).
    "git commit --no-veri -m x", "git -c \"core.hooksPath=/x\" commit -m x", "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/x git commit -m x",
    "export GIT_CONFIG_PARAMETERS=\"'core.hookspath'='x'\"", "$env:GIT_CONFIG_PARAMETERS = 'x'", "git config alias.p \"push --force\"",
    "git config include.path x.cfg", "git -c alias.x=y x", "git config push.default matching", "echo x > .git/hooks/pre-push",
    "cp evil .git/hooks/pre-push",
    // A config option that takes a value does not hide the key; sed writes only in place (pre-push review).
    "git config --file .git/config core.hooksPath /dev/null", "git config --type path core.hooksPath x", "sed -i s/a/b/ .git/hooks/pre-push", "sed -Ei s/a/b/ .git/hooks/pre-push",
    // Swapping the config files git reads (security round 2, N1).
    "GIT_CONFIG_GLOBAL=/tmp/x git commit -m x", "export GIT_CONFIG_SYSTEM=/tmp/x", "GIT_CONFIG_NOSYSTEM=1 git push origin x",
    "HOME=/tmp/h git commit -m x", "XDG_CONFIG_HOME=/tmp/c git push origin x", "export HOME=/tmp/h", "$env:HOME = 'C:/tmp'",
    "git config extensions.worktreeConfig true", "echo x >> ~/.gitconfig", "cp evil ~/.config/git/config", "echo x > .git/config.worktree",
    // Spellings of a protected path (security round 2, Low).
    "echo x > .git/./hooks/pre-push", "echo x > .git//config",
    // mv removes its source; cp -t names the destination first (pre-commit review of the round-2 fix).
    "mv .git/hooks/pre-push /tmp/x", "cp -t .git/hooks evil", "cp --target-directory=.git/hooks evil",
  ]);
  passes([
    "git config --get core.hooksPath", "git push --dry-run origin x", "git commit -m \"explain the -n flag\"", "git commit -am x",
    "git reset --soft HEAD~1", "git push -u origin claude/x", "git push origin --delete old", "git log -n 5", "git clean -fdx",
    "git checkout -- .", "git branch -D x", "git -C ../x status", "git config user.name", "git commit -uno -m x", "git commit -am 'mention git push --force'",
    "git -c user.email=t commit -m \"git push --force\"", "git config --get-urlmatch core.hookspath x", "cat .git/hooks/pre-push.sample",
    "sed -n 1,20p .git/hooks/pre-push",
    // Only the destination of cp and mv is written (code review round 2).
    "cp .git/hooks/pre-push backup/pre-push.bak", "echo $HOME", "cd $HOME", "git config --get extensions.worktreeConfig",
    // Naming a variable is no assignment; a runner word inside a heredoc body is text (pre-commit review of the round-2 fix).
    "grep -rn GIT_CONFIG scripts", "git commit -F - <<'EOF'\nWe now time the git reset --hard rule\nEOF",
  ]);
});

test("quoted prose is no command unless a shell runner takes it, and a heredoc body is no command (code review H2)", () => {
  passes(["gh pr comment 1 --body \"gh pr merge 3 --auto\"", "gh pr create --title t --body \"git push origin main\"", "echo \"git push --force origin x\"",
    "node -e \"git push --force\"", "cat <<'EOF' > note.md\ngit push --force origin x\ngit reset --hard\nEOF", "git push --dry-run origin main",
    "git push -n origin main"]);
  blocks("HK2", ["cat <<'EOF' > note.md\nx\nEOF\ngit push --force origin x", "eval \"git push --force origin x\"", "wsl git push --force origin x",
    // A heredoc piped into a shell, and PowerShell's eval (pre-commit review of the fix).
    "cat <<'EOF' | bash\ngit push --force origin x\nEOF", "iex 'git push --force origin x'", "Invoke-Expression 'git push --force origin x'",
    // A heredoc in ( ) or { } piped into a shell, and source or . reading stdin (security round 2, N4).
    "(cat <<'EOF'\ngit push --force origin x\nEOF\n) | bash", "{ cat <<'EOF'\ngit push --force origin x\nEOF\n} | sh",
    "source /dev/stdin <<'EOF'\ngit push --force origin x\nEOF", ". /dev/stdin <<'EOF'\ngit push --force origin x\nEOF"]);
});

test("HK3 blocks merging a PR, turning on auto-merge and pushing main", () => {
  blocks("HK3", [
    "gh pr merge 1 --auto", "gh pr merge 12 --squash", "gh api -X PUT repos/o/r/pulls/1/merge",
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
    "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) { clientMutationId } }'",
    "gh api -X PATCH repos/o/r -f allow_auto_merge=true", "gh repo edit --enable-auto-merge",
    "git push origin main", "git push origin HEAD:main", "git push origin x:refs/heads/main",
    // -F allow_auto_merge=true is a field, not a message file (code review M6).
    "gh api -X PATCH repos/o/r -F allow_auto_merge=true",
    // Every way to reach main (security H1).
    "git push origin HEAD:heads/main", "git push origin --all", "git push origin --branches", "git push origin 'refs/heads/*:refs/heads/*'",
    "git push origin :", "gh -R o/r pr merge 1", "gh --repo o/r pr merge 1", "gh api -XPUT repos/o/r/pulls/1/merge",
    "gh api 'repos/o/r/pulls/1/merge?x=1' -X PUT", "gh api graphql -F query=@q.graphql", "gh api graphql --input q.json",
    "gh alias set m \"pr merge\"", "git config remote.origin.push refs/heads/x:refs/heads/main",
    // gh pr merge whatever its flags (security round 2, N3).
    "gh pr merge --help", "gh pr merge -h",
  ]);
  // A push without a refspec, or with HEAD or @, pushes the current branch; -C names the folder whose branch counts.
  blocks("HK3", ["git push", "git push -u origin", "git push origin HEAD", "git push origin @"], "main");
  assert.match(shell("git -C other push", { branch: (dir) => (dir === "other" ? "main" : "claude/x") }) ?? "", /^Blocked HK3/);
  passes(["gh pr view 1", "gh api repos/o/r/pulls/1/merge", "gh api -X PATCH repos/o/r -f allow_auto_merge=false",
    "git push origin claude/main-fix", "git push origin maintenance", "git push", "git push origin HEAD", "gh alias list",
    // An explicit GET reads; a branch whose last segment is main is not main (code review round 2).
    "gh api -X GET repos/o/r/pulls/1/merge -f a=b", "git push origin user/main", "git push origin x:user/main"]);
  /** @param {string} tool_name @param {boolean} [enabled] */
  const mcp = (tool_name, enabled) => verdict({ tool_name, tool_input: { enabled, url: "https://github.com/o/r/pull/1" } });
  assert.match(mcp("mcp__ccd_pr__set_auto_merge", true) ?? "", /^Blocked HK3/);
  assert.equal(mcp("mcp__ccd_pr__set_auto_merge", false), null);
  assert.match(mcp("mcp__github__merge_pull_request") ?? "", /^Blocked HK3/);
  assert.match(mcp("mcp__plugin_gh_github__enable_pr_auto_merge", true) ?? "", /^Blocked HK3/);
});

// Without a ruleset (design ops#63, "Bảo vệ main" 4): the merges API, main's ref, the repository's visibility and the
// owner-gate status are the other ways around the merge gate.
test("HK3 blocks the merges API, writing main's ref, changing visibility and writing the owner-gate status", () => {
  blocks("HK3", [
    "gh api -X POST repos/o/r/merges", "gh api repos/o/r/merges -f base=main -f head=x", "gh api /repos/o/r/merges -XPOST",
    "gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc", "gh api -X DELETE repos/o/r/git/refs/heads/main",
    "gh api repos/o/r/git/refs -f ref=refs/heads/main -f sha=abc",
    "gh repo edit --visibility private", "gh repo edit o/r --visibility=public --accept-visibility-change-consequences",
    "gh api -X PATCH repos/o/r -f visibility=private", "gh api -X PATCH repos/o/r -F private=true",
    "gh api -X POST repos/o/r/statuses/abc -f context=owner-gate", "gh api repos/o/r/statuses/abc -f state=success -f context=owner-gate",
    "gh api repos/o/r/statuses/abc --raw-field context=owner-gate", "gh api repos/o/r/statuses/abc --input status.json",
    // Spellings from the tier 3 review: gh takes the last -X; a glued -fkey=v; an encoded or full-URL path; fields from a file.
    "gh api -X GET -X PUT repos/o/r/pulls/5/merge", "gh api -X PATCH repos/o/r -fvisibility=public", "gh api repos/o/r/git/refs -fref=refs/heads/main -f sha=a",
    "gh api repos/o/r/statuses/a -fcontext=owner-gate", "gh api -X PATCH repos/o/r --input body.json", "gh api -X PATCH repos/o/r/git/refs/heads%2Fmain -f sha=a",
    "gh api https://api.github.com/repos/o/r -X PATCH -f visibility=public", "gh api repos/o/r/statuses/a -F context=@ctx.txt",
    "gh api repos/o/r/git/refs --input ref.json",
    // Other GitHub writes that move main or the default branch.
    "gh api graphql -f query='mutation { updateRef(input: {}) { clientMutationId } }'", "gh api graphql -f query='mutation { createRef(input: {}) { clientMutationId } }'",
    "gh api graphql -f query='mutation { mergeBranch(input: {}) { clientMutationId } }'", "gh api graphql -f query='mutation { createCommitOnBranch(input: {}) { clientMutationId } }'",
    "gh api -X PUT repos/o/r/contents/a.txt -f message=x -f content=eA==", "gh api -X PATCH repos/o/r -f default_branch=x",
    "gh api -X POST repos/o/r/branches/x/rename -f new_name=main",
    // gh keeps the last value of a repeated field; renaming main away removes it (security re-check).
    "gh api -X PUT repos/o/r/contents/a.txt -F branch=claude/x --raw-field branch=main -f message=x", "gh api -X POST repos/o/r/branches/main/rename -f new_name=old",
    // Only field flags give fields: a -t, --jq or -H value that looks like one does not (confirm review).
    "gh api -X PUT repos/o/r/contents/a.txt -f branch=main -f message=x -t branch=claude/x",
    "gh api -X PUT repos/o/r/contents/a.txt -f branch=main -f message=x --jq branch=claude/x",
  ]);
  passes([
    "gh api -X PUT repos/o/r/contents/a.txt -f branch=claude/x -f message=x -f content=eA==", "gh api repos/o/r/contents/a.txt",
    "gh api -X PUT -X GET repos/o/r/pulls/5/merge", "gh api -X POST repos/o/r/branches/x/rename -f new_name=claude/y",
    "gh api repos/o/r/merges", "gh api -X GET repos/o/r/git/refs/heads/main", "gh api repos/o/r/git/refs/heads/main",
    "gh api -X PATCH repos/o/r/git/refs/heads/claude/x -f sha=abc", "gh repo view --json visibility", "gh repo edit --description x",
    "gh api repos/o/r/statuses/abc", "gh api -X POST repos/o/r/statuses/abc -f context=ci/other",
  ]);
});

test("tool names of MCP servers loaded through a plugin read as the plain server name", () => {
  assert.equal(normalizeTool("mcp__serena__find_symbol"), "mcp__serena__find_symbol");
  assert.equal(normalizeTool("mcp__plugin_probe-mcp_serena__find_symbol"), "mcp__serena__find_symbol");
  assert.equal(normalizeTool("mcp__plugin_graphify_graphify__query_graph"), "mcp__graphify__query_graph");
  for (const odd of ["mcp__pluginx_serena__a", "mcp__plugin__serena__a", "Read", ""]) assert.equal(normalizeTool(odd), odd, odd);
});

// Lookups are recorded in one place, the evidence of PostToolUse (owner 2026-12-07, Q4 on ops#58).
test("the edit reminder reads the evidence record, counts plugin Serena edits and serena_repl as edits and a worktree file as source", async () => {
  const { sessionNote } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const ctx = { root: "E:/repo", exists: () => true, head: () => "abc" };
  const edit = { tool_name: "Edit", tool_input: { file_path: "E:/repo/src/site/a.js" } };
  assert.match(sessionNote(edit, {}, ctx) ?? "", /Graphify.*Serena/);
  assert.equal(sessionNote(edit, {}, { ...ctx, evidence: { graphify: true, serena: true } }), null);
  assert.equal(sessionNote({ tool_name: "mcp__serena__find_symbol", tool_input: {} }, {}, ctx), null, "a lookup records nothing here");
  assert.ok(sessionNote({ tool_name: "mcp__plugin_x_serena__replace_content", tool_input: { relative_path: "src/site/a.js" } }, {}, ctx));
  assert.ok(sessionNote({ tool_name: "mcp__serena__serena_repl", tool_input: { relative_path: "src/site/a.js" } }, {}, ctx));
  // ops#34: an edit inside a worktree of the main checkout is source of that worktree.
  const wt = {};
  assert.ok(sessionNote({ tool_name: "Edit", tool_input: { file_path: "E:/repo/.claude/worktrees/w/src/site/a.js" } }, wt, ctx));
  assert.equal(wt.sourceEdits, 1);
});

/** @param {object} input @param {object} [extra] */
const call = (input, extra = {}) => ({ subagent_type: "general-purpose", prompt: "x", ...input, ...extra });
/** @param {object} input @param {string} [owner] */
const hk4 = (input, owner = "") => subagentVerdict(input, { routes, owner });

test("HK4 blocks a subagent call off its route and passes one on it", () => {
  /** @type {Array<[object, string]>} */
  const blocked = [
    [call({ description: "[explorer K1] find x", model: "sonnet", effort: "high" }), "higher model without leo:"],
    [call({ description: "find x", model: "haiku", effort: "high" }), "no role"],
    [call({ description: "[nobody K1] find x", model: "haiku", effort: "high" }), "unknown role"],
    [call({ description: "[explorer K4] find x", model: "haiku", effort: "high" }), "level out of range"],
    [call({ description: "[explorer K1] find x" }), "bare call without model and effort"],
    [call({ description: "[explorer K1] find x", model: "haiku" }), "no effort"],
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "low" }), "lower effort"],
    [call({ description: "[code-reviewer K3] review", model: "sonnet", effort: "high" }), "lower model"],
    [call({ description: "[plan K1] plan", model: "fable", effort: "high" }), "fable without a link"],
    [call({ description: "[plan K1] leo: big plan", model: "fable", effort: "high" }), "fable is outside the scale"],
    [{ subagent_type: "code-reviewer", description: "[code-reviewer K3] review", model: "sonnet", effort: "high", prompt: "x" }, "persona with a lower model"],
    [{ subagent_type: "code-reviewer", description: "review", prompt: "x" }, "persona without a role"],
    [call({ description: "[deep-research K1] research", model: "opus", effort: "medium" }), "skill name is not a role"],
    // A persona declares its own role (code review M2).
    [{ subagent_type: "code-reviewer", description: "[explorer K1] review", model: "haiku", effort: "high", prompt: "x" }, "persona under another role"],
    [{ subagent_type: "security-auditor", description: "[explorer K1] audit", prompt: "x" }, "persona under another role, frontmatter"],
  ];
  for (const [input, why] of blocked) {
    const v = hk4(input) ?? "";
    assert.match(v, /^Blocked HK4/, why);
    assert.match(v, anchor("HK4"), why);
  }
  assert.match(hk4({ subagent_type: "code-reviewer", description: "[explorer K1] review", prompt: "x" }) ?? "", /code-reviewer is not explorer/);
  /** @type {Array<[object, string]>} */
  const passed = [
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "high" }), "same model, higher effort"],
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "medium" }), "exact route"],
    [call({ description: "[explorer K1] leo: context dài", model: "sonnet", effort: "high" }), "higher model with leo:"],
    [call({ description: "[plan K1] owner asked https://github.com/o/r/issues/1#issuecomment-2", model: "fable", effort: "high" }), "fable with a link"],
    [{ subagent_type: "code-reviewer", description: "[code-reviewer K3] review", prompt: "x" }, "persona keeps its frontmatter"],
    [{ subagent_type: "fork", description: "continue", prompt: "x" }, "fork runs on the session model"],
    [call({ description: "[security-auditor K3] audit", model: "opus", effort: "xhigh", subagent_type: "security-auditor" }), "persona with its route"],
  ];
  for (const [input, why] of passed) assert.equal(hk4(input), null, why);
});

test("HK4: the owner's 'miễn routing' lets a bare call through until his next message", () => {
  const bare = call({ description: "research" });
  assert.match(hk4(bare) ?? "", /^Blocked HK4/);
  assert.equal(hk4(bare, "Chạy deep-research, miễn routing lần này"), null);
  assert.equal(hk4(bare, "MIỄN ROUTING"), null);
  assert.match(hk4(bare, "routing") ?? "", /^Blocked HK4/);
});

// Transcript records as Claude Code writes them (shapes read from real transcripts, 2026-12-06).
/** @param {string} text */
const human = (text) => ({ type: "user", origin: { kind: "human" }, promptSource: "sdk", turnOrigin: "human", message: { role: "user", content: text } });
/** @param {string} text */
const cliHuman = (text) => ({ type: "user", message: { role: "user", content: text } });
/** @param {string} text */
const notification = (text) => ({ type: "user", origin: { kind: "task-notification" }, promptSource: "system", turnOrigin: "task_notification", message: { role: "user", content: `<task-notification>${text}</task-notification>` } });
/** @param {string} text */
const peer = (text) => ({ type: "user", origin: { kind: "peer", from: "local_x" }, message: { role: "user", content: text } });
/** @param {string} text */
const compacted = (text) => ({ type: "user", turnOrigin: "human", message: { role: "user", content: `This session is being continued from a previous conversation. ${text}` } });
/** @param {string} text */
const ciEvent = (text) => ({ type: "user", promptSource: "sdk", turnOrigin: "auto_continuation", textNotTyped: true, message: { role: "user", content: `<ci-monitor-event>${text}</ci-monitor-event>` } });
/** @param {string} text */
const synthetic = (text) => ({ type: "user", promptSource: "sdk", turnOrigin: "host_synthetic", message: { role: "user", content: `<system-reminder>${text}</system-reminder>` } });
/** @param {string} text */
const meta = (text) => ({ type: "user", isMeta: true, message: { role: "user", content: text } });
/** @param {string} text */
const toolResult = (text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: text }] } });
/** @param {string} text */
const assistant = (text) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
/** @param {string} text */
const command = (text) => ({ type: "user", turnOrigin: "human", message: { role: "user", content: `<command-name>/x</command-name><command-args>${text}</command-args>` } });

test("the owner's latest message skips notifications, peers, compaction summaries, harness text and tool results", () => {
  const phrase = "dùng ultracode";
  assert.equal(latestOwnerMessage([human("a"), human(`b ${phrase}`)]), `b ${phrase}`);
  assert.equal(latestOwnerMessage([human(`b ${phrase}`), notification(phrase.toUpperCase()), assistant("x"), toolResult("y"), meta("Base directory for this skill: x")]), `b ${phrase}`);
  for (const other of [notification, peer, compacted, ciEvent, synthetic, meta, toolResult, assistant]) {
    assert.equal(latestOwnerMessage([human("first"), other(phrase)]), "first", other.name);
  }
  // A CLI session writes no origin: a plain typed prompt counts, but not in a transcript that marks origins (security M3).
  assert.equal(latestOwnerMessage([cliHuman("typed in the CLI")]), "typed in the CLI");
  assert.equal(latestOwnerMessage([human("a"), cliHuman(phrase)]), "a");
  assert.equal(latestOwnerMessage([notification("x")]), null);
  // A slash command the owner typed is his latest message and grants nothing (code review L3).
  assert.equal(latestOwnerMessage([human(phrase), command("x")]), "");
  assert.equal(latestOwnerMessage([human("first"), command(phrase)]), "");
});

test("HK11 passes Workflow only when the owner's latest message says 'dùng ultracode'", () => {
  assert.equal(ultracodeVerdict(latestOwnerMessage([human("Làm việc này, Dùng Ultracode nhé")])), null);
  assert.equal(ultracodeVerdict("chỉ nhắc cụm dùng ultracode trong câu"), null);
  /** @type {Array<[object[], string]>} */
  const denied = [
    [[human("ultracode được không")], "the word alone"],
    [[human("dùng ultracode"), human("tiếp tục")], "the next owner message has no phrase"],
    [[human("tiếp tục"), peer("dùng ultracode")], "a peer message"],
    [[human("tiếp tục"), compacted("dùng ultracode")], "a compaction summary"],
    [[notification("dùng ultracode")], "no owner message"],
    [[human("<system-reminder>dùng ultracode</system-reminder>\ntiếp tục")], "a reminder inside the owner's record (code review L3)"],
    [[human("đừng dùng ultracode")], "a negation (security L5)"],
    [[human("Không dùng ultracode cho việc này")], "a negation (security L5)"],
    [[human("dùng ultracode"), command("x")], "a typed command after the grant"],
  ];
  for (const [records, why] of denied) {
    const v = ultracodeVerdict(latestOwnerMessage(records)) ?? "";
    assert.match(v, /^Blocked HK11/, why);
    assert.match(v, anchor("HK11"), why);
  }
  // A background task notification between the owner's message and the call keeps the permission.
  assert.equal(ultracodeVerdict(latestOwnerMessage([human("dùng ultracode"), assistant("x"), notification("done")])), null);
});

test("transcripts and the ponytail waiver are written by Claude Code and the owner only (security M3, M2)", () => {
  const home = "C:/Users/u/.claude/projects/e--repo";
  for (const payload of [
    { tool_name: "Write", tool_input: { file_path: `${home}/abc.jsonl`, content: "{}" } },
    { tool_name: "Edit", tool_input: { file_path: `${home}/sub/agent-1.jsonl`, old_string: "a", new_string: "b" } },
    { tool_name: "Bash", tool_input: { command: `echo x >> ${home}/abc.jsonl` } },
    { tool_name: "Write", tool_input: { file_path: "E:/repo/.tmp/hooks/ponytail-waiver", content: "Ponytail: owner bỏ qua - https://x - y" } },
    { tool_name: "Bash", tool_input: { command: "echo y >> .tmp/hooks/ponytail-waiver" } },
    { tool_name: "Write", tool_input: { file_path: "E:/repo/.git/hooks/pre-push", content: "exit 0" } },
    { tool_name: "Edit", tool_input: { file_path: "E:/repo/.git/config", old_string: "a", new_string: "b" } },
  ]) assert.match(verdict(payload) ?? "", /^Blocked HK(2|7|11)\b/, JSON.stringify(payload));
  for (const payload of [
    { tool_name: "Read", tool_input: { file_path: `${home}/abc.jsonl` } },
    { tool_name: "Read", tool_input: { file_path: "E:/repo/.tmp/hooks/ponytail-waiver" } },
    { tool_name: "Read", tool_input: { file_path: "E:/repo/.git/config" } },
  ]) assert.equal(verdict(payload), null, JSON.stringify(payload));
});

test("HK12 blocks memory written in Vietnamese outside quotes and code blocks and passes English", () => {
  const home = "C:/Users/u";
  const file = `${home}/.claude/projects/e--repo/memory/note.md`;
  /** @param {string} content @param {string} [file_path] */
  const write = (content, file_path = file) => ({ tool_name: "Write", tool_input: { file_path, content } });
  /** @type {Array<[object, string]>} */
  const blocked = [
    [write("Owner muốn đo trên máy yếu."), "Vietnamese prose"],
    [{ tool_name: "Edit", tool_input: { file_path: file.replaceAll("/", "\\"), old_string: "x", new_string: "thêm dòng" } }, "Edit, Windows path"],
    [{ tool_name: "MultiEdit", tool_input: { file_path: file, edits: [{ old_string: "a", new_string: "ok" }, { old_string: "b", new_string: "sửa" }] } }, "MultiEdit"],
    [write("Log:\n```\nnever closed\nOwner muốn đo trên máy yếu."), "an unclosed fence exempts nothing"],
  ];
  for (const [payload, why] of blocked) {
    const v = memoryVerdict(payload) ?? "";
    assert.match(v, /^Blocked HK12/, why);
    assert.match(v, anchor("HK12"), why);
  }
  /** @type {Array<[object, string]>} */
  const passed = [
    [write('Owner wants device numbers: "chỉ đo máy yếu".'), "double quotes"],
    [write("UI label `Liên hệ` stays as is."), "backticks"],
    [write("Owner said:\n> Đừng hỏi lại.\nSo do not ask again."), "quote line"],
    [write("The log reads:\n```\nĐã xong bước 2\n```\nDone."), "a fenced block (code review L1)"],
    [write("Plain English only."), "English"],
    [write("Ghi chú tiếng Việt", `${home}/repo/docs/x.md`), "not a memory file"],
    [{ tool_name: "Read", tool_input: { file_path: file } }, "a read"],
  ];
  for (const [payload, why] of passed) assert.equal(memoryVerdict(payload), null, why);
});

// The guard process: transcript, routes and modules load on demand; a failure of HK11 blocks, of the others passes.
test("the guard process runs HK4, HK11 and HK12 and takes the right exit when its input breaks", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-hooks-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  /** @param {object[]} records */
  const transcript = (records) => {
    const file = join(dir, `t${Math.random().toString(36).slice(2)}.jsonl`);
    writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
    return file;
  };
  /** @param {object} payload */
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], {
    input: JSON.stringify({ session_id: "g", cwd: dir, ...payload }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
  });
  /** @param {object[] | null} records */
  const workflow = (records) => run({ tool_name: "Workflow", tool_input: { script: "x" }, transcript_path: records ? transcript(records) : join(dir, "missing.jsonl") });
  assert.equal(workflow([human("dùng ultracode")]).status, 0);
  const denied = workflow([human("tiếp")]);
  assert.equal(denied.status, 2);
  assert.match(denied.stderr, /^Blocked HK11/);
  const broken = workflow(null);
  assert.equal(broken.status, 2, "HK11 blocks when the transcript cannot be read");
  assert.match(broken.stderr, /HK11/);

  /** @param {object} input @param {object[]} [records] */
  const agent = (input, records = [human("x")]) => run({ tool_name: "Agent", tool_input: input, transcript_path: transcript(records) });
  const bare = agent({ subagent_type: "general-purpose", description: "x", prompt: "x" });
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, /^Blocked HK4/);
  assert.equal(agent({ subagent_type: "general-purpose", description: "x", prompt: "x" }, [human("miễn routing")]).status, 0);
  assert.equal(agent({ subagent_type: "Explore", description: "[explorer K1] x", model: "haiku", effort: "medium", prompt: "x" }).status, 0);
  // HK4 cannot read its transcript: no "miễn routing", so the bare call is still blocked.
  const noTranscript = run({ tool_name: "Agent", tool_input: { subagent_type: "general-purpose", description: "x", prompt: "x" }, transcript_path: join(dir, "missing.jsonl") });
  assert.equal(noTranscript.status, 2);

  const memory = run({ tool_name: "Write", tool_input: { file_path: join(dir, ".claude", "projects", "p", "memory", "a.md"), content: "Ghi chú" } });
  assert.equal(memory.status, 2);
  assert.match(memory.stderr, /^Blocked HK12/);
});

test("Antigravity's guard covers its MCP, resource, subagent and image tools (K4)", () => {
  const [entry] = JSON.parse(readFileSync(".agents/hooks.json", "utf8"))["truongthinh-secret-guard"].PreToolUse;
  const matcher = new RegExp(`^(${entry.matcher})$`);
  for (const name of ["run_command", "read_file", "write_file", "edit_file", "call_mcp_tool", "mcp_serena_find_symbol", "list_resources",
    "read_resource", "invoke_subagent", "define_subagent", "generate_image"]) {
    assert.match(name, matcher, name);
  }
});

test("Claude Code sends every MCP tool that can merge to the guard", () => {
  const settings = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const matchers = settings.hooks.PreToolUse.map((/** @type {{ matcher: string }} */ h) => new RegExp(`^(${h.matcher})$`));
  for (const tool of ["mcp__github__merge_pull_request", "mcp__ccd_pr__set_auto_merge", "mcp__x__enable_auto_merge"]) {
    assert.ok(matchers.some((/** @type {RegExp} */ m) => m.test(tool)), tool);
  }
});

test("Write and Edit cannot reach the git config files under another spelling (security round 2, N1 and Low)", () => {
  for (const file_path of ["C:/Users/u/.gitconfig", "/home/u/.config/git/config", "E:/repo/.git/config.worktree", "E:/repo/.git/./hooks/pre-push",
    "E:/repo/.git//config", "E:\\repo\\.git\\hooks\\pre-push.", "E:/repo/.git/config."]) {
    assert.match(verdict({ tool_name: "Write", tool_input: { file_path, content: "x" } }) ?? "", /^Blocked HK2/, file_path);
  }
  assert.equal(verdict({ tool_name: "Write", tool_input: { file_path: "E:/repo/docs/gitconfig.md", content: "x" } }), null);
});

// docs/operations/hooks.md "Khi hook lỗi": a guard that fails lets the call through with a reminder and a log line.
test("a failing guard passes the call with a reminder and a hook-errors.log line, for Claude Code and Antigravity (code review M5)", async (t) => {
  const { decide } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const dir = mkdtempSync(join(tmpdir(), "tt-hooks-fail-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const before = process.env.CLAUDE_PROJECT_DIR;
  t.after(() => { if (before === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = before; });
  process.env.CLAUDE_PROJECT_DIR = dir;
  const check = () => { throw new Error("boom"); };
  const claude = await decide({ session_id: "f", tool_name: "Read", tool_input: { file_path: "a.txt" } }, { check });
  assert.equal(claude.exitCode, 0);
  assert.match(JSON.parse(claude.stdout).hookSpecificOutput.additionalContext, /^Reminder hook error/);
  const agy = await decide({ toolCall: { name: "read_file", args: { Path: "a.txt" } } }, { check });
  assert.equal(JSON.parse(agy.stdout).decision, "allow");
  const log = readFileSync(join(dir, ".tmp", "hooks", "hook-errors.log"), "utf8").trim().split("\n");
  assert.equal(log.length, 2);
  assert.match(log[0], /\tHK1\t.*boom/);
});

// A long run of heredocs must not push the guard past its 10 s limit, where Claude Code lets the call through (security
// confirm-review of 6995cd86). Below the 65,536-character cap: closed heredocs, unclosed ones, mismatched delimiters,
// then a force push.
test("a long run of heredocs is decided within a second and cannot hide a forbidden command", () => {
  for (const unit of ["x <<A\nb\nA\n", "x <<A\n", "x <<A1\nb\nA2\n"]) {
    const command = unit.repeat(Math.floor(60000 / unit.length)) + ["git", "push", "--force", "origin", "x"].join(" ");
    const start = performance.now();
    const v = shell(command, onBranch("claude/x")) ?? "";
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `${JSON.stringify(unit)}: ${Math.round(ms)} ms`);
    assert.match(v, /^Blocked HK2/, JSON.stringify(unit));
  }
  // A quoted << is no heredoc: the runner between it and its would-be closer still counts (review of the one-pass scan).
  const push = ["git", "push", "--force", "origin", "main"].join(" ");
  assert.match(shell(`echo "<<B"\nf() { bash; }\nB\nf <<Y\n${push}\nY`, onBranch("claude/x")) ?? "", /^Blocked HK2/);
});
