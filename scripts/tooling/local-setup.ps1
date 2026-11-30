# Local version of cloud-setup.sh for Claude Code skills: install the plugins
# agent-skills, caveman, ponytail, impeccable, i-have-adhd and egm into ~/.claude/skills as
# skills-directory plugins, each at the commit adopted in tooling-skills.json on the skills-state branch
# (skills_state_url in tooling-versions.json; skill-bump.yml adopts a default-branch HEAD after 7 days), with the same owner rules: no plugin hooks, MCP or LSP servers (the
# agent hooks are the repository's pre-tool guard and stop gate in .claude/settings.json and
# .codex/hooks.json), i-have-adhd self-invokes, caveman skills run only when the user invokes them.
# A full run also turns on autoUpdate for the plugin marketplaces in settings.json and registers
# the daily "TruongThinh tool update" task (update-tools.ps1). -SkillsOnly refreshes the skills only.
# MCP servers are still handled by bootstrap.ps1. Run once per machine, then restart Claude Code:
#   pwsh -NoProfile -File scripts/tooling/local-setup.ps1
param([switch]$SkillsOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$cfg = Get-ClaudeConfigDir
$src = Join-Path $cfg "agent-tools/src"
New-Item -ItemType Directory -Force -Path (Join-Path $cfg "skills"), $src | Out-Null
$utf8 = [System.Text.UTF8Encoding]::new($false)
$env:GIT_TERMINAL_PROMPT = "0"
$versions = Get-Content -Raw (Join-Path (Get-ProjectRoot) "tooling-versions.json") | ConvertFrom-Json
$urls = $versions.repository_urls
# Unreadable state: keep every current checkout and link, report each plugin as failed.
$adopted = try { Invoke-RestMethod -Uri $versions.skills_state_url -TimeoutSec 30 } catch {
  Write-Warning "Cannot read $($versions.skills_state_url), kept the current skills: $($_.Exception.Message)"; $null
}

function Edit-Text([string]$Path, [scriptblock]$Change) {
  $text = [System.IO.File]::ReadAllText($Path) -replace "`r`n", "`n"
  [System.IO.File]::WriteAllText($Path, (& $Change $text), $utf8)
}

# Kept identical to cloud-setup.sh by tests/tooling/plugin-setup-sync.test.mjs.
$stripJs = @'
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
'@

$plugins = [ordered]@{
  "agent-skills" = "addyosmani/agent-skills"
  "caveman"      = "juliusbrussee/caveman"
  "ponytail"     = "dietrichgebert/ponytail"
  "impeccable"   = "pbakaus/impeccable"
  "i-have-adhd"  = "ayghri/i-have-adhd"
  "egm"          = "google/elephant-goldfish-model"
}
$failed = @()
foreach ($name in $plugins.Keys) {
  $repo = $plugins[$name]
  $url = [string]$urls.$repo
  if (-not $adopted) { $failed += $name; continue }
  $new = [string]$adopted.$repo.adopted
  if (-not $url -or $new -notmatch '^[0-9a-f]{40}$') { throw "No repository_urls entry or adopted SHA for $repo" }
  $dir = Join-Path $src $name
  # Fetch the adopted commit before touching the checkout; no HEAD fallback, a failed fetch keeps the installed skills.
  if (-not (Test-Path -LiteralPath (Join-Path $dir ".git"))) { git init -q $dir }
  $old = git -C $dir rev-parse -q --verify HEAD 2>$null
  git -C $dir -c credential.helper= fetch -q --depth 1 $url $new
  if ($LASTEXITCODE -ne 0) { Write-Warning "Fetch of adopted $new failed, kept $($old ?? 'nothing'): $repo"; $failed += $name; continue }
  git -C $dir reset -q --hard $new
  git -C $dir clean -q -fdx
  "{0}: {1} -> {2}" -f $repo, ($old ?? "none"), $new
  $root = if ($name -eq "impeccable") { Join-Path $dir "plugin" } else { $dir }

  $link = Join-Path $cfg "skills/$name"
  node -e $stripJs $root
  if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
    throw "Plugin $name still defines hooks, MCP or LSP servers; it was unlinked."
  }
  $existing = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
  if ($existing -and -not $existing.LinkType) { throw "Refusing to replace a real folder: $link" }
  if ($existing) { $existing.Delete() }
  New-Item -ItemType ($IsWindows ? "Junction" : "SymbolicLink") -Path $link -Target $root | Out-Null
}

$adhd = Join-Path $src "i-have-adhd/skills/i-have-adhd/SKILL.md"
if (Test-Path -LiteralPath $adhd) {
  Edit-Text $adhd {
    param($t) ($t -replace "(?m)^disable-model-invocation:.*\n", "").Replace(
      "Invoke with /i-have-adhd;", "Use for every response to the owner, or on /i-have-adhd;")
  }
}
foreach ($skill in Get-ChildItem (Join-Path $src "caveman/skills/*/SKILL.md") -ErrorAction SilentlyContinue) {
  Edit-Text $skill.FullName {
    param($t) if ($t -match "(?m)^disable-model-invocation:") { $t } else { $t -replace "^---\n", "---`ndisable-model-invocation: true`n" }
  }
}

foreach ($name in $plugins.Keys) {
  $ok = Test-Path -LiteralPath (Join-Path $cfg "skills/$name/.claude-plugin/plugin.json")
  "{0} {1}" -f ($ok ? "OK  " : "FAIL"), $name
}
if ($SkillsOnly) {
  if ($failed.Count) { throw "Skill fetch failed: $($failed -join ', ')" }
  return
}

# Marketplace plugins (tooling-versions.json marketplace_plugins): skill-only plugins installed for each listed agent.
# Adding an installed marketplace or plugin again exits 0 (checked 2026-11-30 for Claude Code and Codex), so every run reinstalls the list.
foreach ($entry in @($versions.marketplace_plugins)) {
  if ($entry.agents -contains "claude") {
    claude plugin marketplace add $entry.marketplace | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Claude marketplace add failed: $($entry.marketplace)" }
    claude plugin install $entry.plugin | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Claude plugin install failed: $($entry.plugin)" }
  }
  if (($entry.agents -contains "codex") -and (Get-Command codex -ErrorAction SilentlyContinue)) {
    codex plugin marketplace add $entry.marketplace | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Codex marketplace add failed: $($entry.marketplace)" }
    codex plugin add $entry.plugin | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Codex plugin install failed: $($entry.plugin)" }
  }
  Write-Output "OK   marketplace plugin $($entry.plugin)"
}

# Third-party marketplaces default to auto-update off; turn it on for every entry already in settings.json.
$settings = Join-Path $cfg "settings.json"
if (Test-Path -LiteralPath $settings) {
  node -e '
const fs = require("fs"), f = process.argv[1], s = JSON.parse(fs.readFileSync(f, "utf8"));
for (const m of Object.values(s.extraKnownMarketplaces || {})) m.autoUpdate = true;
fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");' $settings
  if ($LASTEXITCODE -ne 0) { throw "Could not set marketplace autoUpdate in $settings" }
}

# Daily self-update from the main checkout; a linked worktree would leave the task pointing at a path that goes away.
if ($IsWindows) {
  $gitDir = git -C $PSScriptRoot rev-parse --path-format=absolute --git-dir
  $commonDir = git -C $PSScriptRoot rev-parse --path-format=absolute --git-common-dir
  if ($gitDir -ne $commonDir) {
    "SKIP scheduled task: run local-setup.ps1 from the main checkout ($(Split-Path -Parent $commonDir)), not a linked worktree"
  } else {
    $script = Join-Path (Split-Path -Parent $commonDir) "scripts\tooling\update-tools.ps1"
    $action = New-ScheduledTaskAction -Execute "pwsh" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
    $trigger = New-ScheduledTaskTrigger -Daily -At "09:00"
    # StartWhenAvailable runs a missed day at the next logon.
    $taskSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
    Register-ScheduledTask -TaskName "TruongThinh tool update" -Action $action -Trigger $trigger -Settings $taskSettings -Force | Out-Null
    "OK   scheduled task: TruongThinh tool update -> $script"
  }
}
if ($failed.Count) { throw "Skill fetch failed: $($failed -join ', ')" }
