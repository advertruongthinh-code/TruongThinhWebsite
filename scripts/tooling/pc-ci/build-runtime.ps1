# Builds what every slot copies or reads (scripts/tooling/pc-ci/README.md "Runtime"): the GitHub Actions runner for Windows in
# E:\tt-ci\runtime\runner (checked against the SHA-256 its release notes publish) and the Playwright browsers of main's
# lockfile in E:\tt-ci\runtime\ms-playwright. The CI users only read this folder (new-ci-user.ps1), so a job cannot change
# what the next job runs. Run from the pinned copy (task "TT CI runtime", Sunday 03:00) or by hand, as the owner:
#   pwsh -File build-runtime.ps1
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force
$runtime = Join-Path (Get-TtCiRoot) 'runtime'
New-Item -ItemType Directory -Force $runtime | Out-Null

# Playwright version of main's lockfile, so the browsers match what jobs load.
$repo = if ($env:TT_REPO) { $env:TT_REPO } else { 'E:\TruongThinh-Website' }
git -C $repo fetch origin main | Out-Null
$lock = git -C $repo show origin/main:pnpm-lock.yaml
$match = $lock | Select-String -Pattern '^  playwright@([0-9.]+):' | Select-Object -First 1
if (-not $match) { throw 'No playwright@<version> in the packages block of pnpm-lock.yaml on origin/main.' }
$playwright = $match.Matches[0].Groups[1].Value

$work = Join-Path $runtime 'build'
Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $work | Out-Null

# actions/runner, latest release, checked against the SHA-256 the release notes publish.
$release = Invoke-RestMethod -Uri 'https://api.github.com/repos/actions/runner/releases/latest' -Headers @{ 'User-Agent' = 'tt-pc-ci' }
$version = $release.tag_name.TrimStart('v')
$want = [regex]::Match($release.body, '<!-- BEGIN SHA win-x64 -->([0-9a-f]{64})<!-- END SHA win-x64 -->').Groups[1].Value
if (-not $want) { throw "No win-x64 SHA-256 in the release notes of runner $version." }
$zip = Join-Path $work "actions-runner-win-x64-$version.zip"
Invoke-WebRequest -Uri "https://github.com/actions/runner/releases/download/v$version/actions-runner-win-x64-$version.zip" -OutFile $zip
if ((Get-FileHash -Algorithm SHA256 $zip).Hash.ToLowerInvariant() -ne $want) { throw "SHA-256 of runner $version does not match its release notes." }
Expand-Archive -Path $zip -DestinationPath (Join-Path $work 'runner')
Remove-Item $zip

# Browsers of that Playwright version; Windows needs no system packages.
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $work 'ms-playwright'
npx -y "playwright@$playwright" install chromium webkit
if ($LASTEXITCODE) { throw "playwright install failed ($LASTEXITCODE)." }
Remove-Item Env:\PLAYWRIGHT_BROWSERS_PATH

# A slot may be copying the old runner: retry the swap every 30 seconds, ten times.
foreach ($part in 'runner', 'ms-playwright') {
    $target = Join-Path $runtime $part
    for ($try = 1; ; $try++) {
        try {
            if (Test-Path $target) { Remove-Item -Recurse -Force $target }
            Move-Item (Join-Path $work $part) $target
            break
        } catch { if ($try -ge 10) { throw }; Start-Sleep -Seconds 30 }
    }
}
Remove-Item -Recurse -Force $work
$info = [ordered]@{ built = (Get-Date -Format o); runner = $version; playwright = $playwright }
$info | ConvertTo-Json | Set-Content (Join-Path $runtime 'runtime.json')
Write-TtCiLog -Name runtime -Line "built ${runtime}: $($info | ConvertTo-Json -Compress)"
