# Runs one merge-gate round a minute (scripts/tooling/pc-ci/README.md "merge-gate"), from the pinned copy this file sits in:
# E:\tt-ci\bin\<sha>\scripts\tooling\pc-ci\merge-gate.ps1. The token tt-pc-gate is decrypted here and handed to the node
# child in its environment only. No clone, no pnpm install. A named mutex keeps two loops from running at once.
#   pwsh -File merge-gate.ps1 [-DryRun] [-Once]
param([switch]$DryRun, [switch]$Once)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$checkout = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$script = Join-Path $checkout 'scripts\ci\merge-gate.mjs'
$pin = Split-Path -Leaf $checkout
$mutex = [System.Threading.Mutex]::new($false, 'Global\tt-ci-merge-gate')
# A loop killed by Stop-ScheduledTask leaves the mutex abandoned: that counts as acquired.
try { $owned = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { Write-TtCiLog gate 'another merge-gate loop is running: exit'; exit 0 }
try {
    while ($true) {
        $env:GH_TOKEN = Read-PcToken -Name tt-pc-gate
        $env:TT_CI_DIR = Get-TtCiRoot
        if ($pin -match '^[0-9a-f]{40}$') { $env:TT_CI_PIN = $pin }
        try {
            node $script @($(if ($DryRun) { '--dry-run' }))
            if ($LASTEXITCODE) { Write-TtCiLog gate "round exited $LASTEXITCODE" }
        } finally {
            Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue
        }
        if ($Once) { break }
        Start-Sleep 60
    }
} finally {
    $mutex.ReleaseMutex()
}
