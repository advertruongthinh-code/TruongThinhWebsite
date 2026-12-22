param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet("query", "path", "explain", "affected", "def", "callers", "callees", "importers", "tests", "outline")]
  [string]$Command,

  [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
  [string[]]$Arguments
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

# Only the main checkout has a graph; its watcher and Git hooks keep it fresh. No freshness scan here: hashing every
# worktree under .claude/ took minutes and failed whenever another session saved a file (#1736).
$main = Split-Path -Parent (git -C (Get-ProjectRoot) rev-parse --path-format=absolute --git-common-dir)
if (-not (Test-Path -LiteralPath (Join-Path $main "graphify-out\graph.json") -PathType Leaf)) {
  [Console]::Error.WriteLine("Graphify has no graph in $main. Run node scripts/tooling/setup.mjs there, then watch-graphify.ps1.")
  exit 1
}
Set-Location -LiteralPath $main
# callers checks its answer with rg and only notes it when rg is missing.
$env:PATH += ";$(Join-Path $main '.tooling\node\node_modules\@vscode\ripgrep-win32-x64\bin')"
& (Get-GraphifyExe) $Command @Arguments
exit $LASTEXITCODE
