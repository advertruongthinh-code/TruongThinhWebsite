# Builds the CI image tt-ci.vhdx (docs/operations/pc-ci.md "Ảnh gốc"): a fresh Ubuntu 24.04 distro tt-ci-build, provisioned
# by provision.sh through stdin (no drive mount), exported, then unregistered. Never touches the owner's Ubuntu distro.
# Run from the pinned copy E:\tt-ci\bin\<sha>\scripts\tooling\pc-ci\ (task "TT CI image", Sunday 03:00, or by hand).
#   pwsh -File build-image.ps1 [-Drive D|E]
param([ValidatePattern('^[A-Z]$')][string]$Drive)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force
if (-not $Drive) { $Drive = (Read-TtCiConfig).drive }
$base = "${Drive}:\tt-ci"
$build = Join-Path $base 'build'
$imageDir = Join-Path $base 'image'
$distro = 'tt-ci-build'
New-Item -ItemType Directory -Force $build, $imageDir | Out-Null

# Playwright version of main's lockfile, so the image browsers match what jobs install.
$repo = if ($env:TT_REPO) { $env:TT_REPO } else { 'E:\TruongThinh-Website' }
git -C $repo fetch origin main | Out-Null
$lock = git -C $repo show origin/main:pnpm-lock.yaml
$match = $lock | Select-String -Pattern '^  playwright@([0-9.]+):' | Select-Object -First 1
if (-not $match) { throw 'No playwright@<version> in the packages block of pnpm-lock.yaml on origin/main.' }
$playwright = $match.Matches[0].Groups[1].Value

if ((wsl -l -q) -replace "`0", '' -contains $distro) { wsl --unregister $distro | Out-Null }
wsl --install Ubuntu-24.04 --name $distro --location $build --no-launch
if ($LASTEXITCODE) { throw "wsl --install failed ($LASTEXITCODE)." }
try {
    # Automount and interop off before provision.sh runs downloaded code as root (npx, installdependencies.sh).
    wsl -d $distro -u root -- sh -c 'printf "[automount]\nenabled=false\nmountFsTab=false\n[interop]\nenabled=false\nappendWindowsPath=false\n" > /etc/wsl.conf'
    if ($LASTEXITCODE) { throw "Writing wsl.conf failed ($LASTEXITCODE)." }
    wsl --terminate $distro | Out-Null
    # Send-FileInput, not a PowerShell pipe: the pipe adds CRLF after the last byte, a last bash command "\r".
    $code = Send-FileInput -FilePath wsl.exe -ArgumentList @('-d', $distro, '-u', 'root', '--', 'bash', '-s', '--', $playwright) -InputFile (Join-Path $PSScriptRoot 'provision.sh')
    if ($code) { throw "provision.sh failed ($code)." }
    $code = Send-FileInput -FilePath wsl.exe -ArgumentList @('-d', $distro, '-u', 'root', '--', 'sh', '-c', 'mkdir -p /opt/tt-ci && cat > /opt/tt-ci/reset.sh && chmod 700 /opt/tt-ci/reset.sh') -InputFile (Join-Path $PSScriptRoot 'reset.sh')
    if ($code) { throw "Copying reset.sh failed ($code)." }
    $versions = wsl -d $distro -u root -- cat /opt/tt-ci/versions.txt
    wsl --terminate $distro | Out-Null
    $new = Join-Path $imageDir 'tt-ci.new.vhdx'
    wsl --export $distro $new --format vhd
    if ($LASTEXITCODE) { throw "wsl --export failed ($LASTEXITCODE)." }
} finally {
    wsl --unregister $distro | Out-Null
}

# A slot may be copying the old image: retry the swap every 30 seconds, ten times.
$target = Join-Path $imageDir 'tt-ci.vhdx'
for ($try = 1; ; $try++) {
    try { Move-Item -Force $new $target; break }
    catch { if ($try -ge 10) { throw }; Start-Sleep -Seconds 30 }
}
$info = [ordered]@{
    built = (Get-Date -Format o); node = ($versions | Select-Object -First 1); playwright = $playwright
    runner = ($versions | Select-Object -Last 1); sizeGB = [math]::Round((Get-Item $target).Length / 1GB, 2)
}
$info | ConvertTo-Json | Set-Content (Join-Path $imageDir 'image.json')
Write-TtCiLog -Name image -Line "built ${target}: $($info | ConvertTo-Json -Compress)"
