# Creates the local Windows users that run CI jobs (scripts/tooling/pc-ci/README.md "Người dùng CI"): tt-ci-1 .. tt-ci-<Slots>,
# standard accounts in the group tt-ci, hidden from the sign-in screen. Each password is random, never shown, and stored
# only as a DPAPI file of the owner ($HOME\.truongthinh\tt-ci-<n>.dpapi) that runner-slot.ps1 reads.
# Folder access: the group tt-ci is denied every fixed drive except the system drive (E:\ grants Authenticated Users
# Modify, so without the deny a job reads the repo checkouts, backups and E:\tt-ci\bin); explicit grants then open only
# E:\tt-ci\runtime (read) and E:\tt-ci\slot<n> (modify, its own user). An explicit grant wins over an inherited deny.
# The owner runs it once, elevated, and again to add slots; it never touches the owner's own account.
#   pwsh -File scripts\tooling\pc-ci\new-ci-user.ps1 -Slots 1
param([ValidateRange(1, 8)][int]$Slots = 1)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force
$admin = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $admin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this in an elevated PowerShell (Run as administrator).' }

$root = Get-TtCiRoot
$group = 'tt-ci'
$tokenDir = Join-Path $HOME '.truongthinh'
New-Item -ItemType Directory -Force $tokenDir, (Join-Path $root 'runtime') | Out-Null
if (-not (Get-LocalGroup -Name $group -ErrorAction SilentlyContinue)) { New-LocalGroup -Name $group -Description 'TruongThinh CI job users' | Out-Null }

$hidden = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
New-Item -Force $hidden | Out-Null
foreach ($n in 1..$Slots) {
    $name = "tt-ci-$n"
    # 32 random bytes as base64: never printed, only kept as the owner's DPAPI file.
    $bytes = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    $password = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
    if (Get-LocalUser -Name $name -ErrorAction SilentlyContinue) {
        Set-LocalUser -Name $name -Password $password
    } else {
        New-LocalUser -Name $name -Password $password -PasswordNeverExpires -UserMayNotChangePassword -AccountNeverExpires -Description 'TruongThinh CI job user' | Out-Null
    }
    if (-not (Get-LocalGroupMember -Group $group -Member $name -ErrorAction SilentlyContinue)) { Add-LocalGroupMember -Group $group -Member $name }
    Set-ItemProperty -Path $hidden -Name $name -Value 0 -Type DWord
    $password | ConvertFrom-SecureString | Set-Content (Join-Path $tokenDir "$name.dpapi")
    $slot = Join-Path $root "slot$n"
    New-Item -ItemType Directory -Force $slot | Out-Null
    icacls $slot /grant "${name}:(OI)(CI)M" | Out-Null
    if ($LASTEXITCODE) { throw "icacls grant on $slot failed ($LASTEXITCODE)." }
    Write-Host "user $name ready, password stored as $name.dpapi"
}

icacls (Join-Path $root 'runtime') /grant "${group}:(OI)(CI)RX" | Out-Null
if ($LASTEXITCODE) { throw "icacls grant on runtime failed ($LASTEXITCODE)." }
# The deny propagates to every file below each drive root that inherits; on a large drive this takes minutes.
$system = $env:SystemDrive
foreach ($drive in Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.DeviceID -ne $system }) {
    Write-Host "denying $group on $($drive.DeviceID)\ (can take minutes)"
    icacls "$($drive.DeviceID)\" /deny "${group}:(OI)(CI)F" /Q | Out-Null
    if ($LASTEXITCODE) { throw "icacls deny on $($drive.DeviceID)\ failed ($LASTEXITCODE)." }
}
Set-Content (Join-Path $root 'config.json') (@{ slots = $Slots } | ConvertTo-Json)
Write-Host "Done. Next: pwsh -File scripts\tooling\pc-ci\build-runtime.ps1, then check-isolation runs before every job."
