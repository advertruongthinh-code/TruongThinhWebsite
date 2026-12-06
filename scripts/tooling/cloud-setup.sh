#!/bin/bash
# Setup script for this project's Claude cloud environment. The owner pastes the whole file into the
# environment's "Setup script" field; it runs as root before the session starts, possibly before the
# repository is cloned. Facts tested on a Projects cloud thread (2026-12-06): user-level hooks in
# ~/.claude/settings.json and a global core.hooksPath run there; the repository's .claude/settings.json
# hooks do not. So this script only wires user-level entry points to the scripts inside the clone; the
# install logic lives in scripts/tooling/setup.mjs --cloud, so a change there needs no new paste.
#
# Steps: (1) runtime for Serena and chrome-devtools (uv, Python); (2) user-level PreToolUse hooks running
# "$CLAUDE_PROJECT_DIR/scripts/tooling/<hook>", which pass with a warning when the file is missing;
# (3) global core.hooksPath with a pre-push hook running the repository's scripts/tooling/hooks/pre-push.mjs,
# which passes when missing; (4) node <clone>/scripts/tooling/setup.mjs --cloud for each clone under
# /home/user. Without a clone the first command of the cloud thread runs setup.mjs --cloud.
#
# Test knobs: CLOUD_SETUP_ROOT prefixes every machine path (/opt, /home/user); CLOUD_SETUP_OFFLINE=1
# skips network installs. Always exits 0 so a failure does not block the session; per-step results
# go to /opt/agent-tools/setup.log.
set -uo pipefail

ROOT="${CLOUD_SETUP_ROOT:-}"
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

# (2) User-level agent hooks. The single quotes keep $CLAUDE_PROJECT_DIR for the session to expand.
# A missing hook file passes with a warning (owner choice), so a clone of an older branch still works.
hook() { # <file under scripts/tooling>
  printf '%s' 'f="$CLAUDE_PROJECT_DIR/scripts/tooling/'"$1"'"; [ -f "$f" ] && exec node "$f"; echo "cloud-setup: $f missing, hook skipped" >&2; exit 0'
}
# The matchers equal the guard entries of .claude/settings.json (tests/tooling/pre-tool-guard.test.mjs).
if node -e '
const fs = require("fs"), [f, guard] = process.argv.slice(1);
const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
s.hooks = s.hooks || {};
// Rerun: drop the entries an earlier run wrote (this version or the old /opt/agent-tools guard copy).
const ours = (h) => /scripts\/tooling\/|pre-tool-guard/.test(JSON.stringify(h));
s.hooks.PreToolUse = (s.hooks.PreToolUse || []).filter((h) => !ours(h));
const command = { type: "command", command: guard, timeout: 10 };
s.hooks.PreToolUse.push({ matcher: "Bash|PowerShell|mcp__terminal__run_in_terminal|Read|Edit|Write|Grep", hooks: [command] });
s.hooks.PreToolUse.push({ matcher: "MultiEdit|NotebookEdit|Agent|mcp__graphify__.*|mcp__serena__.*", hooks: [command] });
fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");' "$CFG/settings.json" "$(hook pre-tool-guard.mjs)"; then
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
