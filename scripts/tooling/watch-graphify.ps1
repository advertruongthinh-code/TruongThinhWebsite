. (Join-Path $PSScriptRoot "common.ps1")
$root = Get-ProjectRoot
$env:GIT_CONFIG_COUNT = "1"
$env:GIT_CONFIG_KEY_0 = "safe.directory"
$env:GIT_CONFIG_VALUE_0 = $root.Replace("\", "/")

# The same watcher the MCP launcher starts (hooks/graphify_hook.py watch): Markdown changes rebuild the graph too.
Write-Output "Watching $root with Graphify. Press Ctrl+C to stop."
Push-Location $root
try {
  & (Get-ProjectPython) (Join-Path $PSScriptRoot "hooks\graphify_hook.py") watch
  if ($LASTEXITCODE -ne 0) { throw "Graphify watcher failed with exit code $LASTEXITCODE." }
} finally {
  Pop-Location
}
