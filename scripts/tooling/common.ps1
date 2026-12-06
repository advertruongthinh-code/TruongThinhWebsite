Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-ProjectRoot {
  return (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
}

function Get-GlobalToolingRoot {
  $root = if ($env:CODEX_GLOBAL_TOOLING_ROOT) {
    $env:CODEX_GLOBAL_TOOLING_ROOT
  } else {
    Join-Path $env:USERPROFILE ".codex\tooling"
  }
  return [System.IO.Path]::GetFullPath($root)
}

# Graphify runtime that setup.mjs installed: .tooling/current.json of this checkout, else of the main checkout (a
# worktree has no .tooling of its own), else the old user-global install.
function Get-SetupGraphify([string]$Key) {
  $roots = @(Get-ProjectRoot)
  $common = git -C (Get-ProjectRoot) rev-parse --path-format=absolute --git-common-dir 2>$null
  if ($common) { $roots += Split-Path -Parent $common }
  foreach ($root in $roots) {
    $current = Join-Path $root ".tooling\current.json"
    if (Test-Path -LiteralPath $current -PathType Leaf) { return (Get-Content -Raw -LiteralPath $current | ConvertFrom-Json).$Key }
  }
  return $null
}

function Get-ProjectPython {
  $python = Get-SetupGraphify "graphifyPython"
  if (-not $python) { $python = Join-Path (Get-GlobalToolingRoot) "python\Scripts\python.exe" }
  if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "Graphify Python is missing: $python. Run node scripts/tooling/setup.mjs."
  }
  return $python
}

function Get-GraphifyExe {
  $exe = Get-SetupGraphify "graphifyExe"
  if (-not $exe) { $exe = Join-Path (Get-GlobalToolingRoot) "python\Scripts\graphify.exe" }
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw "Graphify is missing: $exe. Run node scripts/tooling/setup.mjs."
  }
  return $exe
}

function Get-ProjectNode {
  $command = Get-Command node -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $bundled = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
  if (Test-Path -LiteralPath $bundled -PathType Leaf) { return $bundled }
  throw "Node 22+ is missing. Install Node or use the Codex bundled runtime."
}

function Get-ProjectPnpm {
  $command = Get-Command pnpm -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $bundled = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\bin\fallback\pnpm.cmd"
  if (Test-Path -LiteralPath $bundled -PathType Leaf) { return $bundled }
  throw "pnpm is missing."
}

function Use-ProjectToolPath {
  $nodeDirectory = Split-Path -Parent (Get-ProjectNode)
  $projectNodeBin = Join-Path (Get-ProjectRoot) "node_modules\.bin"
  $globalRoot = Get-GlobalToolingRoot
  $globalPython = Join-Path $globalRoot "python\Scripts"
  $globalNodeBin = Join-Path $globalRoot "node\node_modules\.bin"
  $globalBin = Join-Path $globalRoot "bin"
  $env:PATH = ((@($globalPython, $globalNodeBin, $globalBin, $projectNodeBin, $nodeDirectory, $env:PATH)) -join ";")
  $env:PYTHONUTF8 = "1"
}

function Initialize-ToolingState {
  $root = Get-ProjectRoot
  foreach ($relative in @(".tooling\logs", ".tooling\state\graphify")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $root $relative) | Out-Null
  }
}

function Get-ClaudeConfigDir {
  if ($env:CLAUDE_CONFIG_DIR) { return $env:CLAUDE_CONFIG_DIR }
  return Join-Path $HOME ".claude"
}

# Supply-chain delay for the self-updating stack: install only package releases at least this old.
$ToolMinAgeDays = 7
function Get-ToolCutoff {
  return (Get-Date).ToUniversalTime().AddDays(-$ToolMinAgeDays).ToString("yyyy-MM-ddTHH:mm:ssZ")
}
function Get-PnpmMinAgeArg {
  return "--config.minimum-release-age=$($ToolMinAgeDays * 24 * 60)"
}
