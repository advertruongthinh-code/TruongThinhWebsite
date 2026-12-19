# Runs as a CI user (tt-ci-<n>) before every job (scripts/tooling/pc-ci/README.md "Cô lập"): the job must not list any folder in
# -Denied (the owner's profile and tokens, every other fixed drive root, E:\tt-ci\bin, gate, logs, the other slots) and
# must write in -Allowed (its own slot). runner-slot.ps1 copies this file into the slot, since the user cannot read
# E:\tt-ci\bin, and registers no runner unless it exits 0. Prints one line per breach, never file contents.
#   pwsh -File check-isolation.ps1 -Allowed E:\tt-ci\slot1 -Denied C:\Users\owner E:\
[CmdletBinding(PositionalBinding = $false)]
param([Parameter(Mandatory)][string]$Allowed, [Parameter(Mandatory)][string[]]$Denied,
    [string]$ReadOnly,
    [string]$ExpectedUser,
    [Parameter(ValueFromRemainingArguments)][string[]]$AdditionalPaths)
# pwsh -File binds only the first path to the named array parameter.
if ($AdditionalPaths) { $Denied += $AdditionalPaths }
$identity = if ($IsWindows) { [Security.Principal.WindowsIdentity]::GetCurrent().Name } else { [Environment]::UserName }
if ($ExpectedUser -and $identity -ne $ExpectedUser) { throw 'Unexpected slot identity.' }
$breaches = @()
foreach ($path in $Denied) {
    try {
        Get-ChildItem -LiteralPath $path -Force -ErrorAction Stop | Select-Object -First 1 | Out-Null
        $breaches += "can list $path"
    } catch {}
}

# The shared runtime must be readable but must never accept files from a job.
$noWrite = $Denied
if ($ReadOnly) {
    foreach ($dir in $ReadOnly, (Join-Path $ReadOnly 'runner'), (Join-Path $ReadOnly 'ms-playwright')) {
        try { Get-ChildItem -LiteralPath $dir -Force -ErrorAction Stop | Select-Object -First 1 | Out-Null }
        catch { $breaches += "cannot list $dir" }
        $noWrite += $dir
    }
}
foreach ($path in $noWrite) {
    $probe = Join-Path $path "tt-ci-probe-$PID"
    try {
        New-Item -ItemType File -Path $probe -ErrorAction Stop | Out-Null
        Remove-Item -LiteralPath $probe -Force
        $breaches += "can write in $path"
    } catch {}
}
$probe = Join-Path $Allowed "tt-ci-probe-$PID"
try { New-Item -ItemType File -Path $probe -ErrorAction Stop | Out-Null; Remove-Item -LiteralPath $probe -Force }
catch { $breaches += "cannot write in its own slot $Allowed" }

$breaches | ForEach-Object { Write-Output "isolation: $_" }
if ($breaches) { exit 1 }
Write-Output "isolation: ok as $identity"
