# Shared helpers of the PC runner scripts (docs/operations/pc-ci.md "Runner trên PC"). Tokens are DPAPI blobs written by
# ConvertFrom-SecureString without a key (store-token.ps1, or the owner's own command); they are decrypted only inside the
# calling process and never passed to WSL.
Set-StrictMode -Version Latest

$script:TokenDir = Join-Path $HOME '.truongthinh'

function Get-TtCiRoot { if ($env:TT_CI_DIR) { $env:TT_CI_DIR } else { 'E:\tt-ci' } }

# E:\tt-ci\config.json: { "drive": "E", "slots": 1, "mode": "C", "reloadEvery": 20 } (design step 6 picks the values).
function Read-TtCiConfig {
    $file = Join-Path (Get-TtCiRoot) 'config.json'
    $config = [ordered]@{ drive = 'E'; slots = 1; mode = 'C'; reloadEvery = 20 }
    if (Test-Path $file) {
        (Get-Content -Raw $file | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $config[$_.Name] = $_.Value }
    }
    [pscustomobject]$config
}

function Read-PcToken {
    param([Parameter(Mandatory)][ValidateSet('tt-pc-runner', 'tt-pc-gate')][string]$Name, [string]$Dir = $script:TokenDir)
    $file = Join-Path $Dir "$Name.dpapi"
    if (-not (Test-Path $file)) { throw "No token file for $Name; the owner runs store-token.ps1 -Name $Name (docs/operations/pc-ci.md)." }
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

# Runs a native command with a file's exact bytes on stdin and returns its exit code; its output goes to the console. A
# PowerShell pipe into a native command adds CRLF after the last byte, which `bash -s` runs as a command "\r" (exit 127).
function Send-FileInput {
    param([Parameter(Mandatory)][string]$FilePath, [string[]]$ArgumentList = @(), [Parameter(Mandatory)][string]$InputFile)
    $start = [System.Diagnostics.ProcessStartInfo]::new($FilePath)
    foreach ($argument in $ArgumentList) { $start.ArgumentList.Add($argument) }
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $process = [System.Diagnostics.Process]::Start($start)
    $bytes = [System.IO.File]::ReadAllBytes($InputFile)
    $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    $process.StandardInput.Close()
    $process.WaitForExit()
    $process.ExitCode
}

function Write-TtCiLog {
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Line)
    $dir = Join-Path (Get-TtCiRoot) 'logs'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $text = "$(Get-Date -Format o) $Line"
    Add-Content -Path (Join-Path $dir "$Name.log") -Value $text
    Write-Host $text
}

Export-ModuleMember -Function Get-TtCiRoot, Read-TtCiConfig, Read-PcToken, Invoke-GitHub, Send-FileInput, Write-TtCiLog
