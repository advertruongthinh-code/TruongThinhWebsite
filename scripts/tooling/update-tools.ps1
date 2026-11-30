# Apply updates to the user-global agent stack (owner 2026-11-30: self-updating, no version pins).
# Every package and skill commit must be at least 7 days old (Get-ToolCutoff in common.ps1).
# local-setup.ps1 registers this as the daily "TruongThinh tool update" task. Each step logs to
# .tooling/state/update-tools.log (rotated at 1 MB) and the run continues past a failure;
# exit 1 only when every step failed.
#   pwsh -NoProfile -File scripts/tooling/update-tools.ps1
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "common.ps1")
$root = Get-ProjectRoot
$stateRoot = Join-Path $root ".tooling\state"
New-Item -ItemType Directory -Force -Path $stateRoot | Out-Null
$log = Join-Path $stateRoot "update-tools.log"
if ((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 1MB) { Move-Item -LiteralPath $log -Destination "$log.1" -Force }

function Write-Log([string]$Text) {
  $line = "{0} {1}" -f (Get-Date).ToUniversalTime().ToString("o"), $Text
  Add-Content -LiteralPath $log -Value $line -Encoding utf8
  Write-Output $line
}

$script:ran = 0
$script:failed = 0
# Run one step; a missing command skips it, an error or non-zero exit counts as failed.
function Invoke-Step([string]$Name, [string]$Command, [scriptblock]$Body) {
  if ($Command -and -not (Get-Command $Command -ErrorAction SilentlyContinue)) { Write-Log "SKIP $Name ($Command not found)"; return }
  $script:ran++
  $output = ""
  try {
    $global:LASTEXITCODE = 0
    $output = & $Body 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw "exit $LASTEXITCODE" }
    Write-Log "OK   $Name"
    if ($output.Trim()) { Add-Content -LiteralPath $log -Value $output.TrimEnd() -Encoding utf8 }
  } catch {
    $script:failed++
    Write-Log "FAIL $Name`: $($_.Exception.Message)"
    if ($output.Trim()) { Add-Content -LiteralPath $log -Value $output.TrimEnd() -Encoding utf8 }
  }
}

$cutoff = Get-ToolCutoff
Write-Log "update-tools start (cutoff $cutoff)"
$globalRoot = Get-GlobalToolingRoot
$pythonScripts = Join-Path $globalRoot "python\Scripts"
$python = Join-Path $pythonScripts "python.exe"
$venvUv = Join-Path $pythonScripts "uv.exe"
if ((Test-Path -LiteralPath $python -PathType Leaf) -and (Test-Path -LiteralPath $venvUv -PathType Leaf)) {
  # bootstrap.ps1 installs uv and Graphify into this environment; uv pip applies the age limit that pip lacks.
  Invoke-Step "uv pip upgrade uv graphifyy" $null { & $venvUv pip install --python $python --upgrade --exclude-newer $cutoff uv "graphifyy[all]" }
  # The query stamp patch edits the installed graphify package, so an upgrade must re-apply it.
  Invoke-Step "patch graphify query" $null { & (Join-Path $PSScriptRoot "patch-graphify-query.ps1") -Python $python }
}
$uv = Get-Command uv -ErrorAction SilentlyContinue
if ($uv -and $uv.Source.StartsWith($pythonScripts, [System.StringComparison]::OrdinalIgnoreCase)) {
  Write-Log "SKIP uv self update (uv was installed by pip in $pythonScripts; the step above updates it)"
} else {
  Invoke-Step "uv self update" "uv" { uv self update }
}
if ($uv) {
  # Only the uv tools this repository installs (cloud-setup.sh names the same two).
  $uvTools = uv tool list 2>$null | Out-String
  foreach ($tool in @("graphifyy", "serena-agent")) {
    if ($uvTools -match "(?m)^$([regex]::Escape($tool)) ") { Invoke-Step "uv tool upgrade $tool" "uv" { uv tool upgrade $tool --exclude-newer $cutoff } }
  }
}
$globalNode = Join-Path $globalRoot "node"
if (Test-Path -LiteralPath (Join-Path $globalNode "package.json")) {
  # bootstrap.ps1 installs the Impeccable CLI with pnpm here; this package.json is the named package list.
  Invoke-Step "pnpm update global node" $null { & (Get-ProjectPnpm) --dir $globalNode update --latest (Get-PnpmMinAgeArg) }
}
Invoke-Step "skills (local-setup -SkillsOnly)" "pwsh" { pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "local-setup.ps1") -SkillsOnly }
$known = Join-Path (Get-ClaudeConfigDir) "plugins\known_marketplaces.json"
if (Test-Path -LiteralPath $known) {
  foreach ($marketplace in (Get-Content -Raw -LiteralPath $known | ConvertFrom-Json).PSObject.Properties.Name) {
    Invoke-Step "marketplace $marketplace" "claude" { claude plugin marketplace update $marketplace }
  }
}
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  Write-Log "SKIP winget GitHub.cli (winget not found)"
} else {
  winget list --id GitHub.cli --exact --accept-source-agreements --disable-interactivity *> $null
  if ($LASTEXITCODE -ne 0) { Write-Log "SKIP winget GitHub.cli (not installed through winget)" }
  else {
    Invoke-Step "winget GitHub.cli" "winget" {
      winget upgrade --id GitHub.cli --exact --silent --accept-source-agreements --accept-package-agreements --disable-interactivity
      # 0x8A15002B (UPDATE_NOT_APPLICABLE): GitHub CLI is already current.
      if ($LASTEXITCODE -eq -1978335189) { $global:LASTEXITCODE = 0 }
    }
  }
}

Write-Log "update-tools done: $($script:ran - $script:failed)/$($script:ran) steps OK"
if ($script:ran -gt 0 -and $script:failed -eq $script:ran) { exit 1 }
exit 0
