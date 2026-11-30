#!/bin/bash
# Setup script for the Claude Code cloud environment ("Default" at claude.ai/code).
# Installs the owner's global agent stack for every cloud session and every repo:
# agent-skills, caveman, ponytail, impeccable, i-have-adhd, graphify, serena,
# chrome-devtools, find-skills, egm (google/elephant-goldfish-model).
# Ponytail 5 drops ponytail-mcp; the ultra rule loads via CLAUDE.md and the skill.
#
# Owner rule: skills, commands, agents and MCP only; the one agent hook is the secret guard
# scripts/tooling/pre-tool-guard.mjs (owner 2026-11-21), fetched from main because this file is pasted.
# Each plugin loads as a skills-directory plugin (~/.claude/skills/<name>/ with
# .claude-plugin/plugin.json) linked to the commit adopted in tooling-skills.json on skills-state (skill-bump.yml
# adopts a default-branch HEAD after 7 days), with hooks, MCP and LSP servers removed. MCP servers live in
# the local plugin "cloud-stack". Packages install the newest release at least 7 days old (owner 2026-11-30).
# Always exits 0 so an install failure does not block the session; see
# /opt/agent-tools/setup.log for per-item results.
set -uo pipefail

CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
T="${AGENT_TOOLS_DIR:-/opt/agent-tools}"
BIN="$HOME/.local/bin"
mkdir -p "$T/src" "$CFG/skills"
# Redirect to a regular file: with `exec > >(tee ...)`, a bare `wait` also waits for tee and deadlocks.
exec >"$T/setup.log" 2>&1 </dev/null
export DO_NOT_TRACK=1 GIT_TERMINAL_PROMPT=0

CUTOFF="$(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ)"
# Skill repositories: mirrors repository_urls in tooling-versions.json (this file is pasted before the
# repository exists, so it cannot read it); tests/tooling/plugin-setup-sync.test.mjs keeps them equal.
# The commit to install is the adopted SHA in the skills-state branch file (skills_state_url, mirrored the same
# way); no HEAD fallback, and an unreadable file links no skill plugin.
SKILLS_JSON="$(curl -fsSL --max-time 30 https://raw.githubusercontent.com/advertruongthinh-code/TruongThinhWebsite/skills-state/tooling-skills.json)" ||
  echo "FAIL tooling-skills.json: no skill is installed"
fetch() { # <owner/repo>: checkout of the adopted commit; on failure the directory is removed, so it is not linked
  local d="$T/src/${1#*/}" old sha
  # Only a full 40-hex SHA reaches git fetch: anything else (e.g. an option such as --upload-pack) installs nothing.
  sha="$(node -e 'try { const s = JSON.parse(process.argv[1])[process.argv[2]].adopted; if (/^[0-9a-f]{40}$/.test(s)) process.stdout.write(s) } catch {}' "$SKILLS_JSON" "$1")"
  old="$(git -C "$d" rev-parse -q --verify HEAD 2>/dev/null)"
  rm -rf "$d"
  if [ -n "$sha" ] && git init -q "$d" &&
    git -C "$d" -c credential.helper= fetch -q --depth 1 "https://github.com/$1.git" "$sha" &&
    git -C "$d" checkout -q FETCH_HEAD; then
    echo "skill $1: ${old:-none} -> $sha"
  else
    rm -rf "$d"; echo "FAIL skill $1: adopted commit ${sha:-missing} not fetched, not linked"
  fi
}

fetch addyosmani/agent-skills &
fetch juliusbrussee/caveman &
fetch dietrichgebert/ponytail &
fetch pbakaus/impeccable &
fetch ayghri/i-have-adhd &
fetch vercel-labs/skills &
fetch google/elephant-goldfish-model &
{
  uv tool install -q -U --python 3.13 --exclude-newer "$CUTOFF" "graphifyy[all]"
  uv tool install -q -U --python 3.13 --exclude-newer "$CUTOFF" serena-agent
} &
npm install -g --silent --no-audit --no-fund --before="$CUTOFF" \
  impeccable chrome-devtools-mcp &
wait

[ -d "$T/src/skills/skills/find-skills" ] && ln -sfnT "$T/src/skills/skills/find-skills" "$CFG/skills/find-skills"

# Global rules: a copy of the codex:global-stack block in scripts/tooling/bootstrap.ps1
# (Claude local import qua ~/.claude/CLAUDE.md). tests/tooling/global-rules-sync.test.mjs
# makes CI fail when the two copies drift or the doctor.ps1 check no longer matches.
cat > "$CFG/CLAUDE.md" <<'EOF'
## Global agent stack

Apply these rules in the main agent and every coordinator, explorer, worker, reviewer, and subagent.

1. Always load `ponytail` in ultra mode; it controls implementation minimalism. The `i-have-adhd` skill self-invokes to shape actionable structure. Caveman skills run only when the user invokes them; never self-invoke them. A closer project `AGENTS.md` may explicitly disable Caveman.
2. For codebase or project-content exploration, query Graphify first for architecture, relationships, cross-document links, and blast radius; then use `rg` for exact symbols and references. Graphify includes meaningful text, PDF, and Office content but excludes media and generated/vendor state.
3. For visible UI changes, load `impeccable` and run `impeccable detect`. These integrations use skills/rules only; the agent hooks are the repository's `scripts/tooling/pre-tool-guard.mjs` and `scripts/tooling/stop-gate.mjs`.
4. Start every task with `using-agent-skills` and load only matching skills. Skills define workflow and gates while the host agent, Claude Code or Codex chooses native solo, worker, or reviewer execution. The main agent retains intent, architecture, diff inspection, verification, and final acceptance; personas do not invoke personas.
5. For approved execution plans, assess ambiguity, scope, risk and verifiability, then choose direct execution or host-native collaboration when tools are callable and ownership is clear. Main may implement small, clear, low-risk tasks. Choose model/effort from callable host capabilities to minimize total effort to acceptance; lower routes require more specific briefs. Apply the same routing to semantic tasks. Specify model/effort when allowed; record requested and observed effective values, or unknown. Never use a separate user-visible task to bypass native capability limits.
6. Build or update the Graphify semantic index only when the user explicitly requests it. Otherwise report pending semantic files and do not spawn extraction workers, merge chunks, or write semantic cache or manifest state; structural AST refresh may still run through approved wrappers and watchers.
7. Verify information, knowledge, and decisions against local evidence and primary official sources. Mark every inference explicitly, re-check unstable facts, and never present an unsupported guess as fact.
8. Each time a skill is used, whether self-selected, user-invoked with `/`, or loaded mid-task, first write one chat line: `Skill: <name> (<self|user>): <reason>`.
EOF
"$BIN/graphify" install </dev/null  # the skill registered by the same block is appended to CLAUDE.md

# One Chromium for impeccable and chrome-devtools; root needs --no-sandbox.
cat > /usr/local/bin/chromium <<'EOF'
#!/bin/sh
exec /opt/pw-browsers/chromium --no-sandbox "$@"
EOF
chmod +x /usr/local/bin/chromium

# Remove hooks, MCP and LSP servers in place: hooks/hooks.json, .mcp.json, .lsp.json, the manifest keys and
# the same keys in Markdown frontmatter (bare, quoted, block or flow style, after a BOM); the rest of hooks/ stays. A plugin that still defines
# one is not linked (FAIL in setup.log) so the session still starts. A component directory that is a symlink
# is rejected with "path escapes plugin directory", so link the checkout root itself.
# Kept identical to local-setup.ps1 by tests/tooling/plugin-setup-sync.test.mjs.
read -r -d '' STRIP_JS <<'EOF'
// strip-plugin:start
// Remove lifecycle hooks, MCP and LSP servers from a plugin checkout, then exit 1 when any definition remains.
const fs = require("fs"), path = require("path"), root = process.argv[1];
const keys = ["hooks", "mcpServers", "lspServers"];
const manifest = path.join(root, ".claude-plugin", "plugin.json");
const files = ["hooks/hooks.json", ".mcp.json", ".lsp.json"].map((f) => path.join(root, f));
for (const f of files) fs.rmSync(f, { force: true });
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
const m = readJson(manifest);
for (const k of keys) delete m[k];
fs.writeFileSync(manifest, JSON.stringify(m, null, 2) + "\n");
// Frontmatter key, bare or quoted.
const key = `["']?(?:${keys.join("|")})["']?[ \\t]*:`;
// A denied top-level key and its value: the key line plus every line up to the next top-level key (block or flow style).
const block = new RegExp(`^${key}[^\\n]*\\n(?:(?!["']?[\\w-]+["']?[ \\t]*:)[^\\n]*\\n)*`, "gm");
// Leftover check: a denied key at a line start or inside a flow mapping.
const found = new RegExp(`(?:^|[{,][ \\t]*)${key}`, "m");
const front = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---)/;
const markdown = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name === ".git" || e.name === "node_modules" ? [] :
  e.isDirectory() ? markdown(path.join(dir, e.name)) : e.name.endsWith(".md") ? [path.join(dir, e.name)] : []);
const left = files.filter((f) => fs.existsSync(f));
const after = readJson(manifest);
if (keys.some((k) => k in after)) left.push(manifest);
for (const f of markdown(root)) {
  const text = fs.readFileSync(f, "utf8"), head = text.match(front);
  if (!head) continue;
  const body = (head[2] + "\n").replace(block, "").replace(/\n$/, "");
  if (body !== head[2]) fs.writeFileSync(f, head[1] + body + head[3] + text.slice(head[0].length));
  if (found.test(body)) left.push(f);
}
if (left.length) { console.error("Hook, MCP or LSP definition remains: " + left.join(", ")); process.exit(1); }
// strip-plugin:end
EOF
unhook() { # <checkout> <name>
  if node -e "$STRIP_JS" "$1"; then ln -sfnT "$1" "$CFG/skills/$2"; else rm -f "$CFG/skills/$2"; echo "FAIL $2: hook, MCP or LSP definition remains, not linked"; fi
}
unhook "$T/src/agent-skills" agent-skills
unhook "$T/src/caveman" caveman
unhook "$T/src/ponytail" ponytail
unhook "$T/src/impeccable/plugin" impeccable
unhook "$T/src/i-have-adhd" i-have-adhd
# EGM keeps its own disable-model-invocation: agents read its SKILL.md and follow it (docs/claude.md upstream).
unhook "$T/src/elephant-goldfish-model" egm
# Only after stripping: hide the npm CLI so the skill's launcher caches the engine its checkout names.
[ -e "$CFG/skills/impeccable" ] && PATH=/usr/bin:/bin "$T/src/impeccable/plugin/skills/impeccable/scripts/impeccable" engine-probe
# Owner choice: i-have-adhd self-invokes (same as local-setup.ps1).
sed -i -e '/^disable-model-invocation:/d' \
  -e 's|Invoke with /i-have-adhd;|Use for every response to the owner, or on /i-have-adhd;|' \
  "$T/src/i-have-adhd/skills/i-have-adhd/SKILL.md"
# Owner choice: the caveman skill runs only when the user invokes it (same as local-setup.ps1).
for f in "$T"/src/caveman/skills/*/SKILL.md; do
  grep -q '^disable-model-invocation:' "$f" || sed -i '1a disable-model-invocation: true' "$f"
done

# Stale protection without lifecycle hooks: one watcher per repo, graphify-mcp reloads graph.json itself.
cat > "$T/graphify-mcp-live" <<EOF
#!/bin/sh
# Project threads start in /home/user with the repo cloned below it: fall back to the only child Git repo.
root="\$(git rev-parse --show-toplevel 2>/dev/null)" ||
  { set -- */.git; [ "\$#" -eq 1 ] && [ -e "\$1" ] && root="\$(dirname "\$1")"; }
[ -n "\$root" ] && cd "\$root"
if [ -f .graphifyignore ] || [ -d graphify-out ]; then
  mkdir -p graphify-out
  pid="\$(cat graphify-out/.watch.pid 2>/dev/null)"
  if [ -z "\$pid" ] || ! kill -0 "\$pid" 2>/dev/null; then
    nohup sh -c '"$BIN/graphify" update . && exec "$BIN/graphify" watch .' >/dev/null 2>&1 </dev/null &
    echo \$! > graphify-out/.watch.pid
  fi
fi
exec "$BIN/graphify-mcp"
EOF
chmod +x "$T/graphify-mcp-live"

# Local plugin holding the MCP servers.
P="$T/cloud-stack"
mkdir -p "$P/.claude-plugin"
cat > "$P/.claude-plugin/plugin.json" <<'EOF'
{"name": "cloud-stack", "version": "1.3.0",
 "description": "MCP servers for the owner's agent stack in cloud sessions"}
EOF
cat > "$P/.mcp.json" <<EOF
{"mcpServers": {
  "graphify": {"command": "$T/graphify-mcp-live"},
  "serena": {"command": "$BIN/serena", "args": ["start-mcp-server", "--transport", "stdio",
    "--context", "claude-code", "--project-from-cwd",
    "--enable-web-dashboard", "false", "--open-web-dashboard", "false"]},
  "chrome-devtools": {"command": "$(command -v chrome-devtools-mcp)", "args": ["--headless", "--isolated",
    "--executablePath", "/usr/local/bin/chromium", "--no-usage-statistics",
    "--no-performance-crux", "--redact-network-headers"]}
}}
EOF
ln -sfnT "$P" "$CFG/skills/cloud-stack"

# Pre-tool guard (TOOLING.md): blocks reading .env, keytabs, private keys and force-push; notes Graphify, Serena and reviewer calls.
# This user-level copy is the secret backstop and runs alone: the advisor reminders (scripts/tooling/advisor-audit.mjs) and the
# Stop and SubagentStop gates come from the repository's .claude/settings.json once the session runs in its checkout. Owner
# 2026-11-30: cloud sessions are on hold; audit this file again before the next cloud session.
curl -fsSL https://raw.githubusercontent.com/advertruongthinh-code/TruongThinhWebsite/main/scripts/tooling/pre-tool-guard.mjs \
  -o "$T/pre-tool-guard.mjs" &&
  node -e '
const fs = require("fs"), f = process.argv[1], cmd = process.argv[2];
const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
s.hooks = s.hooks || {};
s.hooks.PreToolUse = (s.hooks.PreToolUse || []).filter((h) => !JSON.stringify(h).includes("pre-tool-guard"));
s.hooks.PreToolUse.push({ matcher: "Bash|PowerShell|mcp__terminal__run_in_terminal|Read|Edit|Write|Grep", hooks: [{ type: "command", command: cmd }] });
s.hooks.PreToolUse.push({ matcher: "MultiEdit|NotebookEdit|Agent|mcp__graphify__.*|mcp__serena__.*", hooks: [{ type: "command", command: cmd }] });
// Third-party marketplaces default to auto-update off; turn it on for every entry (same as local-setup.ps1).
for (const m of Object.values(s.extraKnownMarketplaces || {})) m.autoUpdate = true;
fs.writeFileSync(f, JSON.stringify(s, null, 2));' "$CFG/settings.json" "node $T/pre-tool-guard.mjs"

# Marketplace plugins: mirrors marketplace_plugins (agent "claude") in tooling-versions.json; skill-only, no hooks or MCP.
mkt() { # <owner/repo> <plugin@marketplace>
  claude plugin marketplace add "$1" >/dev/null 2>&1 && claude plugin install "$2" >/dev/null 2>&1 &&
    echo "OK   marketplace plugin $2" || echo "FAIL marketplace plugin $2"
}
mkt GoogleChrome/modern-web-guidance modern-web-guidance@googlechrome

for f in "$CFG"/skills/{agent-skills,caveman,ponytail,impeccable,i-have-adhd,egm,cloud-stack}/.claude-plugin/plugin.json \
  "$CFG"/skills/{graphify,find-skills}/SKILL.md \
  "$CFG/CLAUDE.md" "$T/pre-tool-guard.mjs" "$BIN"/{graphify,graphify-mcp,serena} "$T/graphify-mcp-live" \
  "$HOME/.impeccable/bin"; do
  [ -e "$f" ] && echo "OK   $f" || echo "FAIL $f"
done
for c in impeccable chrome-devtools-mcp; do
  command -v "$c" >/dev/null && echo "OK   $c" || echo "FAIL $c"
done
grep -l '"hooks"' "$CFG"/skills/*/.claude-plugin/plugin.json && echo "FAIL hooks in a manifest"
ls "$CFG"/skills/*/hooks/hooks.json 2>/dev/null && echo "FAIL default hooks.json left"
exit 0
