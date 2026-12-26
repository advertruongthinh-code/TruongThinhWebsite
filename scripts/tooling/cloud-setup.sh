#!/bin/bash
# Claude cloud environment setup, run as root before the session. Paste the whole file into the Setup script field,
# which takes at most 100 lines of 200 bytes (cloud-setup.test.mjs): the why lives in scripts/tooling/README.md.
set -uo pipefail
ROOT="${CLOUD_SETUP_ROOT:-}"
# Never touch a real machine by accident (an owner PC, a CI runner as a normal user): stop before the first write.
os="$(uname -s 2>/dev/null)"; uid="$(id -u 2>/dev/null)"
if [ -z "$ROOT" ] && { [ "$os" != Linux ] || [ "$uid" != 0 ]; }; then
  echo "cloud-setup: refusing to run outside a cloud VM (uname -s: ${os:-unknown}, id -u: ${uid:-unknown});" \
    "it runs only on Linux as root, or set CLOUD_SETUP_ROOT for a test run"
  exit 0
fi
CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
T="$ROOT/opt/agent-tools"
mkdir -p "$T/githooks" "$CFG"
# Redirect to a regular file, not a tee process substitution, so the script never waits on tee.
exec >"$T/setup.log" 2>&1 </dev/null
export DO_NOT_TRACK=1 GIT_TERMINAL_PROMPT=0
# setup.mjs --cloud installs the engines here; the user settings below give a thread the same path.
export PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright"
# The script has about 5 minutes: setup.mjs cuts its steps off here, so the log still says which one was late.
export CLOUD_SETUP_DEADLINE=$(( $(date +%s) + 270 ))
ok() { echo "OK   $*"; }; fail() { echo "FAIL $*"; }
# (1) Runtime for Serena (pinned uvx in setup.mjs); chrome-devtools uses node and the image Chromium.
if [ -n "${CLOUD_SETUP_OFFLINE:-}" ]; then echo "SKIP runtime: offline"
elif ! command -v uv >/dev/null; then fail "runtime: uv missing, Serena will not start"
elif timeout 90 uv python install -q 3.13; then ok "runtime: uv $(uv --version), Python 3.13"
else fail "runtime: uv python install 3.13"; fi
# (2) User hooks mirroring .claude/settings.json; a missing script passes and says so as hook JSON on stdout.
if node -e '
const fs = require("fs"), [f, home] = process.argv.slice(1);
const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
s.hooks = s.hooks || {};
s.env = { ...s.env, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH };
const table = [
  ["PreToolUse", "Bash|PowerShell|Monitor|mcp__terminal__run_in_terminal|Read|Edit|Write|Grep|Glob", "pre-tool-guard.mjs", 30],
  ["PreToolUse", "MultiEdit|NotebookEdit|Workflow|mcp__.*(merge|create_or_update_file|push_files|delete_file).*|mcp__(plugin_[^_]+_)?(graphify|serena)__.*", "pre-tool-guard.mjs", 30],
  ["PreToolUse", "Agent|Task|Skill|mcp__ccd_session(_mgmt)?__(start_session|set_session_model)|mcp__scheduled-tasks__(create|update)_scheduled_task", "pre-tool-guard.mjs", 30],
  ["SessionStart", "startup", "worktree-clean.mjs", 20],
  ["SessionStart", "startup|resume", "hooks/handoff.mjs", 20],
  ["Stop", null, "hooks/handoff.mjs", 10],
  ["PreCompact", null, "hooks/handoff.mjs", 10],
  ["PostToolUse", "Skill|Agent|Task", "hooks/skill-announce.mjs", 5],
  ["UserPromptExpansion", null, "hooks/skill-announce.mjs", 5],
  ["MessageDisplay", null, "hooks/skill-announce.mjs", 5],
];
// Rerun: drop the entries any earlier version wrote under every event; an event left empty goes.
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
  // CLAUDE_PROJECT_DIR is empty on a Projects thread (working directory /home/user): try git, then the first clone.
  const dir = `d="\${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"`;
  const clones = `[ -f "$f" ] || for c in "${home}"/*/scripts/tooling/${file}; do f="$c"; break; done`;
  // A thread with a clone also runs the project copy: skip then, so a hook runs once; the HK guard always runs.
  const once = file === "pre-tool-guard.mjs" ? "" :
    `[ -n "$CLAUDE_PROJECT_DIR" ] && grep -qF "scripts/tooling/${file}" "$CLAUDE_PROJECT_DIR/.claude/settings.json" 2>/dev/null && exit 0; `;
  return { type: "command", command: `${once}${dir}; f="$d/scripts/tooling/${file}"; ${clones}; [ -f "$f" ] && exec node "$f"; ${missing}; exit 0`, timeout };
};
for (const [event, matcher, file, timeout] of table) s.hooks[event].push({ ...(matcher && { matcher }), hooks: [hook(file, event, timeout)] });
// Third-party marketplaces default to auto-update off; only this file writes extraKnownMarketplaces.
for (const m of Object.values(s.extraKnownMarketplaces || {})) if (m && typeof m === "object") m.autoUpdate = true;
fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");' "$CFG/settings.json" "$ROOT/home/user"
then ok "user hooks: $CFG/settings.json"; else fail "user hooks: $CFG/settings.json not written"; fi
# (3) Global Git hook. core.hooksPath makes Git skip each repository .git/hooks, so only this pre-push runs.
cat >"$T/githooks/pre-push" <<'EOF'
#!/bin/sh
f="$(git rev-parse --show-toplevel 2>/dev/null)/scripts/tooling/hooks/pre-push.mjs"
[ -f "$f" ] && exec node "$f" "$@"
echo "cloud-setup: $f missing, pre-push checks skipped (CI still runs)" >&2
exit 0
EOF
chmod +x "$T/githooks/pre-push"
git config --global core.hooksPath "$T/githooks" && ok "git core.hooksPath: $T/githooks" || fail "git core.hooksPath"
# (4) Project install from each clone (skills, MCP servers, pnpm install, Playwright browsers, .tooling/host.json).
found=
for g in "$ROOT"/home/user/*/.git; do
  [ -e "$g" ] || continue
  c="${g%/.git}"; found=1
  if [ ! -f "$c/scripts/tooling/setup.mjs" ]; then fail "setup.mjs missing in $c: run node scripts/tooling/setup.mjs --cloud after merging main"
  elif (cd "$c" && node scripts/tooling/setup.mjs --cloud); then ok "setup.mjs --cloud in $c"
  else fail "setup.mjs --cloud in $c (exit $?)"; fi
done
[ -n "$found" ] || echo "SKIP setup.mjs: no clone under $ROOT/home/user yet; the cloud thread runs it first"
# A run cut off at the time limit has no FAIL line, only no DONE.
echo DONE
exit 0
