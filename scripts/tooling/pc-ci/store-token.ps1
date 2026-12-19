# Stores a PC token as a DPAPI blob of the current Windows user (scripts/tooling/pc-ci/README.md "Token"). The owner pastes the
# fine-grained PAT at the hidden prompt; tokens.mjs pipes it on stdin instead. Same format as the owner's own command:
#   Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content "$HOME\.truongthinh\<name>.dpapi"
#   pwsh -File scripts\tooling\pc-ci\store-token.ps1 -Name tt-pc-runner
param(
    [Parameter(Mandatory)][ValidateSet('tt-pc-runner', 'tt-pc-gate')][string]$Name,
    [string]$Dir = (Join-Path $HOME '.truongthinh')
)
$ErrorActionPreference = 'Stop'
$secure = if ([Console]::IsInputRedirected) {
    $line = [Console]::In.ReadLine()
    if ([string]::IsNullOrWhiteSpace($line)) { throw 'No token on stdin.' }
    ConvertTo-SecureString $line.Trim() -AsPlainText -Force
} else {
    Read-Host -AsSecureString "Paste $Name (hidden)"
}
New-Item -ItemType Directory -Force $Dir | Out-Null
$secure | ConvertFrom-SecureString | Set-Content (Join-Path $Dir "$Name.dpapi")
Write-Host "Saved $Name to $(Join-Path $Dir "$Name.dpapi"). Check it: pwsh -File scripts\tooling\pc-ci\check-token.ps1"
