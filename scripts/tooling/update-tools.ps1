# Apply updates to the user-global agent stack (owner 2026-11-30: self-updating, no version pins).
# local-setup.ps1 registers this as the daily "TruongThinh tool update" task. Each step logs to
# .tooling/state/update-tools.log and the run continues past a failure; exit 1 only when every step failed.
#   pwsh -NoProfile -File scripts/tooling/update-tools.ps1 [-IfDue]
param([switch]$IfDue)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "common.ps1")
$root = Get-ProjectRoot
$stateRoot = Join-Path $root ".tooling\state"
New-Item -ItemType Directory -Force -Path $stateRoot | Out-Null
$log = Join-Path $stateRoot "update-tools.log"

if ($IfDue -and (Test-Path -LiteralPath $log) -and (Get-Date) - (Get-Item -LiteralPath $log).LastWriteTime -lt [timespan]::FromHours(24)) { exit 0 }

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

Write-Log "update-tools start"
$globalRoot = Get-GlobalToolingRoot
$python = Join-Path $globalRoot "python\Scripts\python.exe"
if (Test-Path -LiteralPath $python -PathType Leaf) {
  # bootstrap.ps1 installs uv and Graphify with pip into this environment, which uv tool upgrade does not reach.
  Invoke-Step "pip upgrade uv graphifyy" $null { & $python -m pip install --disable-pip-version-check --upgrade uv "graphifyy[all]" }
  # The query stamp patch edits the installed graphify package, so an upgrade must re-apply it.
  Invoke-Step "patch graphify query" $null { & (Join-Path $PSScriptRoot "patch-graphify-query.ps1") -Python $python }
}
Invoke-Step "uv self update" "uv" { uv self update }
Invoke-Step "uv tool upgrade" "uv" { uv tool upgrade --all }
Invoke-Step "npm update -g" "npm" { npm update -g }
$globalNode = Join-Path $globalRoot "node"
if (Test-Path -LiteralPath (Join-Path $globalNode "package.json")) {
  # bootstrap.ps1 installs the Impeccable CLI with pnpm here, outside npm -g.
  Invoke-Step "pnpm update global node" $null { & (Get-ProjectPnpm) --dir $globalNode update --latest }
}
Invoke-Step "skills (local-setup -SkillsOnly)" "pwsh" { pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "local-setup.ps1") -SkillsOnly }
$known = Join-Path $HOME ".claude\plugins\known_marketplaces.json"
if (Test-Path -LiteralPath $known) {
  foreach ($marketplace in (Get-Content -Raw -LiteralPath $known | ConvertFrom-Json).PSObject.Properties.Name) {
    Invoke-Step "marketplace $marketplace" "claude" { claude plugin marketplace update $marketplace }
  }
}
Invoke-Step "winget GitHub.cli" "winget" {
  winget upgrade --id GitHub.cli --silent
  # 0x8A15002B (UPDATE_NOT_APPLICABLE): GitHub CLI is already current.
  if ($LASTEXITCODE -eq -1978335189) { $global:LASTEXITCODE = 0 }
}

Write-Log "update-tools done: $($script:ran - $script:failed)/$($script:ran) steps OK"
if ($script:ran -gt 0 -and $script:failed -eq $script:ran) { exit 1 }
exit 0
