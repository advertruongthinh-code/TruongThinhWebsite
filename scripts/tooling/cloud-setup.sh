#!/bin/bash
# Setup script for this project's Claude cloud environment. The owner pastes the whole file into the
# environment's "Setup script" field; it runs as root before the session starts, possibly before the
# repository is cloned. Facts tested on a Projects cloud thread (2026-12-06): user-level hooks in
# ~/.claude/settings.json and a global core.hooksPath run there; the repository's .claude/settings.json
# hooks do not. So this script only wires user-level entry points to the scripts inside the clone; the
# install logic lives in scripts/tooling/setup.mjs --cloud, so a change there needs no new paste.
#
# Steps: (1) runtime for Serena and chrome-devtools (uv, Python); (2) user-level hooks for every event of
# .claude/settings.json running "$CLAUDE_PROJECT_DIR/scripts/tooling/<hook>" (the working directory's repository when
# that variable is empty, as on a Projects cloud thread); when the file is missing the hook passes and prints hook JSON
# (systemMessage, plus additionalContext except on Stop events) so the session sees it; (3) global
# core.hooksPath with a pre-push hook running the repository's scripts/tooling/hooks/pre-push.mjs, which passes
# when missing; (4) node <clone>/scripts/tooling/setup.mjs --cloud for each clone under /home/user. Without a
# clone the first command of the cloud thread runs setup.mjs --cloud.
#
# Test knobs: CLOUD_SETUP_ROOT prefixes every machine path (/opt, /home/user); CLOUD_SETUP_OFFLINE=1
# skips network installs. Without CLOUD_SETUP_ROOT the script acts only on Linux as root (the cloud VM) and
# otherwise exits before writing anything. Always exits 0 so a failure does not block the session; per-step
# results go to /opt/agent-tools/setup.log.
set -uo pipefail

ROOT="${CLOUD_SETUP_ROOT:-}"
# Never touch a real machine by accident (an owner PC, a CI runner as a normal user): stop before the first write.
if [ -z "$ROOT" ]; then
  os="$(uname -s 2>/dev/null)"; uid="$(id -u 2>/dev/null)"
  if [ "$os" != Linux ] || [ "$uid" != 0 ]; then
    echo "cloud-setup: refusing to run outside a cloud VM (uname -s: ${os:-unknown}, id -u: ${uid:-unknown});" \
      "it runs only on Linux as root, or set CLOUD_SETUP_ROOT for a test run"
    exit 0
  fi
fi
CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
T="$ROOT/opt/agent-tools"
mkdir -p "$T/githooks" "$CFG"
# Redirect to a regular file, not a tee process substitution, so the script never waits on tee.
exec >"$T/setup.log" 2>&1 </dev/null
export DO_NOT_TRACK=1 GIT_TERMINAL_PROMPT=0
ok() { echo "OK   $*"; }
fail() { echo "FAIL $*"; }

# (1) Runtime: Serena runs through a pinned uvx (setup.mjs); chrome-devtools uses node and the image's Chromium.
if [ -n "${CLOUD_SETUP_OFFLINE:-}" ]; then
  echo "SKIP runtime: offline"
elif ! command -v uv >/dev/null; then
  fail "runtime: uv missing, Serena will not start"
elif uv python install -q 3.13; then
  ok "runtime: uv $(uv --version), Python 3.13"
else
  fail "runtime: uv python install 3.13"
fi

# (2) User-level agent hooks, the same events, matchers and scripts as .claude/settings.json
# (tests/tooling/cloud-setup.test.mjs, pre-tool-guard.test.mjs). $CLAUDE_PROJECT_DIR stays for the session to expand.
# A missing hook file passes with a warning (owner choice), so a clone of an older branch still works; the warning
# is hook JSON on stdout because the session does not show a passing hook's stderr.
if node -e '
const fs = require("fs"), [f, home] = process.argv.slice(1);
const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
s.hooks = s.hooks || {};
// [event, matcher (null: every call), script under scripts/tooling/, timeout in seconds], in the order of
// .claude/settings.json.
const table = [
  ["PreToolUse", "Bash|PowerShell|mcp__terminal__run_in_terminal|Read|Edit|Write|Grep|Glob", "pre-tool-guard.mjs", 10],
  ["PreToolUse", "MultiEdit|NotebookEdit|Workflow|mcp__.*merge.*|mcp__(plugin_[^_]+_)?(graphify|serena)__.*", "pre-tool-guard.mjs", 10],
  ["PreToolUse", "Read|Glob|Bash|Grep", "hooks/graphify-guard.mjs", 10],
  ["PreToolUse", "Read|Grep|Bash|mcp__(plugin_[^_]+_)?serena__.*", "hooks/serena-remind.mjs", 10],
  ["SessionStart", "startup|resume|clear|compact", "hooks/ponytail-ultra.mjs", 10],
  ["SessionStart", "compact", "hooks/graphify-guard.mjs", 10],
  ["SessionStart", "startup", "worktree-clean.mjs", 20],
  ["SubagentStart", null, "hooks/ponytail-ultra.mjs", 10],
  ["PostToolUse", "Skill|Agent|Task", "hooks/skill-announce.mjs", 5],
  ["PostToolUse", "mcp__(plugin_[^_]+_)?graphify__.*", "hooks/graphify-guard.mjs", 10],
  ["UserPromptExpansion", null, "hooks/skill-announce.mjs", 5],
  ["MessageDisplay", null, "hooks/skill-announce.mjs", 5],
  ["SessionEnd", null, "hooks/serena-remind.mjs", 10],
];
// Rerun: drop the entries an earlier run wrote (this version, an older one with more events, or the old
// /opt/agent-tools guard copy) under every event; an event left empty goes.
const ours = (h) => /scripts\/tooling\/|pre-tool-guard/.test(JSON.stringify(h));
for (const event of Object.keys(s.hooks)) {
  s.hooks[event] = (s.hooks[event] || []).filter((h) => !ours(h));
  if (!s.hooks[event].length) delete s.hooks[event];
}
for (const [event] of table) s.hooks[event] = s.hooks[event] || [];
const hook = (file, event, timeout) => {
  const note = `cloud-setup: scripts/tooling/${file} missing in this clone, ${event} hook skipped`;
  const out = { systemMessage: note, hookSpecificOutput: { hookEventName: event, additionalContext: note } };
  // The JSON has no $, backquote or backslash, so a double-quoted shell word prints it unchanged.
  const missing = `echo ${JSON.stringify(JSON.stringify(out))}`;
  // A Projects cloud thread runs user hooks with CLAUDE_PROJECT_DIR empty and the working directory at /home/user,
  // outside the clone: try the variable, then the repository of the working directory, then the first clone there.
  const dir = `d="\${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"`;
  const clones = `[ -f "$f" ] || for c in "${home}"/*/scripts/tooling/${file}; do f="$c"; break; done`;
  // Claude Code also runs the project copy when the session project is a clone whose .claude/settings.json
  // names the script (cloud thread with a repository, 2026-12-13): skip here so the hook runs once. pre-tool-guard
  // always runs here too: it is the HK guard, and a second run only costs time.
  const once = file === "pre-tool-guard.mjs" ? "" :
    `[ -n "$CLAUDE_PROJECT_DIR" ] && grep -qF "scripts/tooling/${file}" "$CLAUDE_PROJECT_DIR/.claude/settings.json" 2>/dev/null && exit 0; `;
  return { type: "command", command: `${once}${dir}; f="$d/scripts/tooling/${file}"; ${clones}; [ -f "$f" ] && exec node "$f"; ${missing}; exit 0`, timeout };
};
for (const [event, matcher, file, timeout] of table) {
  s.hooks[event].push({ ...(matcher && { matcher }), hooks: [hook(file, event, timeout)] });
}
// Third-party marketplaces default to auto-update off; turn it on for every entry. Only this cloud file writes
// extraKnownMarketplaces, so setup.mjs has no counterpart.
for (const m of Object.values(s.extraKnownMarketplaces || {})) if (m && typeof m === "object") m.autoUpdate = true;
fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");' "$CFG/settings.json" "$ROOT/home/user"; then
  ok "user hooks: $CFG/settings.json"
else
  fail "user hooks: $CFG/settings.json not written"
fi

# (3) Global Git hook. core.hooksPath makes Git skip each repository's .git/hooks, so only this pre-push runs.
cat >"$T/githooks/pre-push" <<'EOF'
#!/bin/sh
# Written by cloud-setup.sh: run the repository's pre-push checks when this branch has them.
f="$(git rev-parse --show-toplevel 2>/dev/null)/scripts/tooling/hooks/pre-push.mjs"
[ -f "$f" ] && exec node "$f" "$@"
echo "cloud-setup: $f missing, pre-push checks skipped (CI still runs)" >&2
exit 0
EOF
chmod +x "$T/githooks/pre-push"
git config --global core.hooksPath "$T/githooks" && ok "git core.hooksPath: $T/githooks" || fail "git core.hooksPath"

# (4) Project install from the clone (skills, Serena, chrome-devtools, .tooling/host.json).
found=
for g in "$ROOT"/home/user/*/.git; do
  [ -e "$g" ] || continue
  c="${g%/.git}"; found=1
  if [ ! -f "$c/scripts/tooling/setup.mjs" ]; then
    fail "setup.mjs missing in $c: run node scripts/tooling/setup.mjs --cloud after merging main"
  elif (cd "$c" && node scripts/tooling/setup.mjs --cloud); then
    ok "setup.mjs --cloud in $c"
  else
    fail "setup.mjs --cloud in $c (exit $?)"
  fi
done
[ -n "$found" ] || echo "SKIP setup.mjs: no clone under $ROOT/home/user yet; the cloud thread runs it first"
exit 0
