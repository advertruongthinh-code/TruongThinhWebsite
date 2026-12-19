# Checks the two PC tokens have exactly the access the design asks (scripts/tooling/pc-ci/README.md "Token", design step 5).
# Prints one PASS or FAIL line per check, never a token value; exits 1 on any FAIL so the owner fixes that token.
# The registration-token request creates a token GitHub expires after one hour; nothing is registered.
#   pwsh -File scripts\tooling\pc-ci\check-token.ps1 [-Name tt-pc-runner|tt-pc-gate]
param([ValidateSet('tt-pc-runner', 'tt-pc-gate', 'all')][string]$Name = 'all')
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$website = 'advertruongthinh-code/TruongThinhWebsite'
$printwork = 'advertruongthinh-code/PrintWork'
$failed = 0
function Test-Call([string]$Token, [string]$Label, [string]$Method, [string]$Path, [int[]]$Expect) {
    $status = (Invoke-GitHub -Token $Token -Method $Method -Path $Path).Status
    $ok = $Expect -contains $status
    if (-not $ok) { $script:failed++ }
    Write-Host ('{0} {1}: {2} {3} -> HTTP {4} (want {5})' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $Label, $Method, $Path, $status, ($Expect -join ' or '))
}

if ($Name -in 'tt-pc-runner', 'all') {
    $token = Read-PcToken -Name tt-pc-runner
    Test-Call $token 'tt-pc-runner' GET "/repos/$website/actions/runners" 200
    Test-Call $token 'tt-pc-runner' POST "/repos/$website/actions/runners/registration-token" 201
    Test-Call $token 'tt-pc-runner' GET "/repos/$printwork/actions/runners" 200
    Test-Call $token 'tt-pc-runner (no PR access)' GET "/repos/$website/pulls" 403, 404
}
if ($Name -in 'tt-pc-gate', 'all') {
    $token = Read-PcToken -Name tt-pc-gate
    $main = (Invoke-GitHub -Token $token -Path "/repos/$website/commits/main").Body.sha
    Test-Call $token 'tt-pc-gate' GET "/repos/$website/pulls" 200
    Test-Call $token 'tt-pc-gate' GET "/repos/$website/commits/$main/status" 200
    Test-Call $token 'tt-pc-gate' GET "/repos/$website/actions/variables" 200
    Test-Call $token 'tt-pc-gate (no Administration)' GET "/repos/$website/actions/runners" 403, 404
    $now = Get-Date
    $usage = Invoke-GitHub -Token $token -Path "/users/advertruongthinh-code/settings/billing/usage?year=$($now.Year)&month=$($now.Month)"
    $repos = @($usage.Body.usageItems | Where-Object { $_.product -eq 'actions' } | ForEach-Object { ($_.repositoryName -split '/')[-1] } | Sort-Object -Unique)
    $billing = $usage.Status -eq 200 -and ($repos -contains 'TruongThinhWebsite') -and ($repos -contains 'PrintWork')
    if (-not $billing) { $failed++ }
    Write-Host ('{0} tt-pc-gate billing usage: HTTP {1}, Actions repos: {2}. Without it: ACTIONS_READ_TOKEN fallback (scripts/tooling/pc-ci/README.md)' -f ($(if ($billing) { 'PASS' } else { 'FAIL' })), $usage.Status, ($repos -join ', '))
}
if ($failed) { Write-Host "$failed check(s) failed; fix the token permissions named above."; exit 1 }
Write-Host 'All token checks passed.'
