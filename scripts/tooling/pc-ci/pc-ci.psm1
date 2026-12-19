# Shared helpers of the PC runner scripts (scripts/tooling/pc-ci/README.md "Runner trên PC"). Tokens and the passwords of the CI
# users are DPAPI blobs written by ConvertFrom-SecureString without a key (store-token.ps1, new-ci-user.ps1, or the owner's
# own command); they are decrypted only inside the calling process and never reach a job.
Set-StrictMode -Version Latest

$script:TokenDir = Join-Path $HOME '.truongthinh'

function Get-TtCiRoot { if ($env:TT_CI_DIR) { $env:TT_CI_DIR } else { 'E:\tt-ci' } }

# E:\tt-ci\config.json: { "slots": <n>, "heavy": <n> }: how many serve loops run jobs in parallel (install-tasks.ps1), default
# 1, and how many of them may run a heavy browser suite at once (runner-slot.ps1, pick-job.mjs), default 1.
function Read-TtCiConfig {
    $file = Join-Path (Get-TtCiRoot) 'config.json'
    $config = [ordered]@{ slots = 1; heavy = 1 }
    if (Test-Path $file) {
        (Get-Content -Raw $file | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $config[$_.Name] = $_.Value }
    }
    [pscustomobject]$config
}

function Read-PcToken {
    param([Parameter(Mandatory)][ValidateSet('tt-pc-runner', 'tt-pc-gate')][string]$Name, [string]$Dir = $script:TokenDir)
    $file = Join-Path $Dir "$Name.dpapi"
    if (-not (Test-Path $file)) { throw "No token file for $Name; the owner runs store-token.ps1 -Name $Name (scripts/tooling/pc-ci/README.md)." }
    $secure = Get-Content -Raw $file | ForEach-Object { $_.Trim() } | ConvertTo-SecureString
    [System.Net.NetworkCredential]::new('', $secure).Password
}

# GitHub REST call with a PC token. Returns @{ Status; Body }; never throws on an HTTP status, so callers decide.
function Invoke-GitHub {
    param([Parameter(Mandatory)][string]$Token, [string]$Method = 'GET', [Parameter(Mandatory)][string]$Path, $Body)
    $headers = @{ Authorization = "Bearer $Token"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = 'tt-pc-ci' }
    $request = @{ Method = $Method; Uri = "https://api.github.com$Path"; Headers = $headers; SkipHttpErrorCheck = $true; StatusCodeVariable = 'status' }
    if ($null -ne $Body) { $request.Body = ($Body | ConvertTo-Json -Depth 10 -Compress); $request.ContentType = 'application/json' }
    $result = Invoke-RestMethod @request
    @{ Status = [int]$status; Body = $result }
}

# The CI user of a slot (new-ci-user.ps1): a standard local account in the group tt-ci, password from its DPAPI file.
function Get-SlotCredential([int]$Slot) {
    $file = Join-Path $script:TokenDir "tt-ci-$Slot.dpapi"
    if (-not (Test-Path $file)) { throw "No password file for tt-ci-$Slot; the owner runs new-ci-user.ps1 (scripts/tooling/pc-ci/README.md)." }
    [pscredential]::new("$env:COMPUTERNAME\tt-ci-$Slot", ((Get-Content -Raw $file).Trim() | ConvertTo-SecureString))
}

# Kills every process of a slot's CI user: the job's leftovers, or the runner after GitHub confirmed its removal.
# Reading other users' processes needs the elevated task (install-tasks.ps1).
function Stop-SlotProcesses([int]$Slot) {
    $owner = "$env:COMPUTERNAME\tt-ci-$Slot"
    Get-Process -IncludeUserName -ErrorAction SilentlyContinue | Where-Object { $_.UserName -eq $owner } | Stop-Process -Force -ErrorAction SilentlyContinue
}

function Write-TtCiLog {
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Line)
    $dir = Join-Path (Get-TtCiRoot) 'logs'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $text = "$(Get-Date -Format o) $Line"
    Add-Content -Path (Join-Path $dir "$Name.log") -Value $text
    Write-Host $text
}

Export-ModuleMember -Function Get-TtCiRoot, Read-TtCiConfig, Read-PcToken, Invoke-GitHub, Get-SlotCredential, Stop-SlotProcesses, Write-TtCiLog
