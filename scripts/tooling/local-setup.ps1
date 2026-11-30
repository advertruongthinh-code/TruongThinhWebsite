# Local version of cloud-setup.sh for Claude Code skills: install the plugins
# agent-skills, caveman, ponytail, impeccable, i-have-adhd and egm at their default branch HEAD into
# ~/.claude/skills as skills-directory plugins, with the same owner rules:
# no plugin hooks (the agent hooks are the repository's pre-tool guard and stop gate in .claude/settings.json and .codex/hooks.json), i-have-adhd self-invokes, caveman skills run only when the user invokes them.
# A full run also turns on autoUpdate for the plugin marketplaces in ~/.claude/settings.json and registers
# the daily "TruongThinh tool update" task (update-tools.ps1). -SkillsOnly refreshes the skills only.
# MCP servers are still handled by bootstrap.ps1. Run once per machine, then restart Claude Code:
#   pwsh -NoProfile -File scripts/tooling/local-setup.ps1
param([switch]$SkillsOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$cfg = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME ".claude" }
$src = Join-Path $cfg "agent-tools/src"
New-Item -ItemType Directory -Force -Path (Join-Path $cfg "skills"), $src | Out-Null
$utf8 = [System.Text.UTF8Encoding]::new($false)

function Edit-Text([string]$Path, [scriptblock]$Change) {
  $text = [System.IO.File]::ReadAllText($Path) -replace "`r`n", "`n"
  [System.IO.File]::WriteAllText($Path, (& $Change $text), $utf8)
}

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
  $dir = Join-Path $src $name
  # Fetch before touching the checkout, so an offline run keeps the installed skills.
  if (-not (Test-Path -LiteralPath (Join-Path $dir ".git"))) { git init -q $dir }
  $old = git -C $dir rev-parse -q --verify HEAD 2>$null
  git -C $dir fetch -q --depth 1 "https://github.com/$repo.git" HEAD
  if ($LASTEXITCODE -ne 0) { Write-Warning "Fetch failed, kept $($old ?? 'nothing'): $repo"; $failed += $name; continue }
  git -C $dir reset -q --hard FETCH_HEAD
  git -C $dir clean -q -fdx
  "{0}: {1} -> {2}" -f $repo, ($old ?? "none"), (git -C $dir rev-parse HEAD)
  $root = if ($name -eq "impeccable") { Join-Path $dir "plugin" } else { $dir }

  # Remove hooks: the default hooks/hooks.json and the same key in the manifest.
  Remove-Item -LiteralPath (Join-Path $root "hooks/hooks.json") -Force -ErrorAction SilentlyContinue
  $manifest = Join-Path $root ".claude-plugin/plugin.json"
  $json = Get-Content -Raw $manifest | ConvertFrom-Json
  $json.PSObject.Properties.Remove("hooks")
  [System.IO.File]::WriteAllText($manifest, ($json | ConvertTo-Json -Depth 20), $utf8)

  $link = Join-Path $cfg "skills/$name"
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

# Third-party marketplaces default to auto-update off; turn it on for every entry already in settings.json.
$settings = Join-Path $cfg "settings.json"
if (Test-Path -LiteralPath $settings) {
  node -e '
const fs = require("fs"), f = process.argv[1], s = JSON.parse(fs.readFileSync(f, "utf8"));
for (const m of Object.values(s.extraKnownMarketplaces || {})) m.autoUpdate = true;
fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");' $settings
  if ($LASTEXITCODE -ne 0) { throw "Could not set marketplace autoUpdate in $settings" }
}

# Daily self-update; StartWhenAvailable runs a missed day at the next logon.
if ($IsWindows) {
  $script = Join-Path $PSScriptRoot "update-tools.ps1"
  $action = New-ScheduledTaskAction -Execute "pwsh" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
  $trigger = New-ScheduledTaskTrigger -Daily -At "09:00"
  $taskSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName "TruongThinh tool update" -Action $action -Trigger $trigger -Settings $taskSettings -Force | Out-Null
  "OK   scheduled task: TruongThinh tool update"
}
if ($failed.Count) { throw "Skill fetch failed: $($failed -join ', ')" }
