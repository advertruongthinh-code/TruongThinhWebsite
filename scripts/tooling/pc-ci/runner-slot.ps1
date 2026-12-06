# One CI slot on the PC (docs/operations/pc-ci.md "Slot"): a WSL distro tt-ci-<n> that runs one JIT runner, one job, at a
# time. Task "TT CI slot <n>" (install-tasks.ps1) starts it at logon from the pinned copy. Each loop:
#   1. E:\tt-ci\pause present: take no new job;
#   2. the website repo must be private (a public repo would run fork code here);
#   3. prepare the distro: mode R reloads the image every job, mode C runs reset.sh and reloads every reloadEvery jobs;
#   4. pick the repo with the oldest matching queued job (pick-repo.mjs), ask GitHub for a JIT config with tt-pc-runner;
#   5. run the runner as user runner until its one job ends; after 10 idle minutes re-register for the other repo, but stop
#      the runner only after GitHub confirmed the DELETE, so a job already given to it is never cut.
#   pwsh -File runner-slot.ps1 -Slot 1
param([Parameter(Mandatory)][ValidateRange(1, 8)][int]$Slot)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$website = 'advertruongthinh-code/TruongThinhWebsite'
$repos = @($website, 'advertruongthinh-code/PrintWork')
$labelsFor = @{ $website = @('tt-pc'); 'advertruongthinh-code/PrintWork' = @('tt-pc', 'printwork') }
$distro = "tt-ci-$Slot"
$root = Get-TtCiRoot
$log = "slot$Slot"
$pickRepo = Join-Path $PSScriptRoot 'pick-repo.mjs'
$jobsSinceReload = [int]::MaxValue
$etags = @{}
$runsSeen = @{}

function Get-Distros { (wsl -l -q) -replace "`0", '' | Where-Object { $_ } }

function Import-Slot($config) {
    $dir = "$($config.drive):\tt-ci\slot$Slot"
    if ((Get-Distros) -contains $distro) { wsl --unregister $distro | Out-Null }
    New-Item -ItemType Directory -Force $dir | Out-Null
    Copy-Item -Force "$($config.drive):\tt-ci\image\tt-ci.vhdx" (Join-Path $dir 'ext4.vhdx')
    wsl --import-in-place $distro (Join-Path $dir 'ext4.vhdx')
    if ($LASTEXITCODE) { throw "wsl --import-in-place failed ($LASTEXITCODE)." }
    $script:jobsSinceReload = 0
}

function Initialize-Slot($config) {
    $mustReload = $config.mode -eq 'R' -or $jobsSinceReload -ge $config.reloadEvery -or -not ((Get-Distros) -contains $distro)
    if (-not $mustReload) {
        wsl --terminate $distro | Out-Null
        wsl -d $distro -u root -- /opt/tt-ci/reset.sh | Out-Null
        if ($LASTEXITCODE) { $mustReload = $true; Write-TtCiLog $log 'reset.sh failed: reloading the image' }
    }
    if ($mustReload) { Import-Slot $config }
}

# Queued jobs of both repos; runs read with an ETag, jobs read only for runs that changed since the last loop.
function Get-QueuedJobs([string]$Token) {
    $byRepo = @{}
    foreach ($repo in $repos) {
        $jobs = @()
        foreach ($status in 'queued', 'in_progress') {
            $key = "$repo|$status"
            $headers = @{ Authorization = "Bearer $Token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'tt-pc-ci' }
            if ($etags[$key]) { $headers['If-None-Match'] = $etags[$key].etag }
            $response = Invoke-WebRequest -Uri "https://api.github.com/repos/$repo/actions/runs?status=$status&per_page=50" -Headers $headers -SkipHttpErrorCheck
            if ($response.StatusCode -eq 304) { $runs = $etags[$key].runs }
            elseif ($response.StatusCode -eq 200) {
                $runs = @(($response.Content | ConvertFrom-Json).workflow_runs | ForEach-Object { @{ id = $_.id; updated = $_.updated_at } })
                $etags[$key] = @{ etag = $response.Headers['ETag'] | Select-Object -First 1; runs = $runs }
            } else { continue }
            foreach ($run in $runs) {
                $runKey = "$repo|$($run.id)"
                if (-not $runsSeen[$runKey] -or $runsSeen[$runKey].updated -ne $run.updated) {
                    $body = (Invoke-GitHub -Token $Token -Path "/repos/$repo/actions/runs/$($run.id)/jobs?per_page=100").Body
                    $runsSeen[$runKey] = @{ updated = $run.updated; jobs = @($body.jobs | Select-Object status, labels, created_at) }
                }
                $jobs += $runsSeen[$runKey].jobs
            }
        }
        $byRepo[$repo] = $jobs
    }
    $byRepo
}

function Remove-OfflineRunners([string]$Token) {
    foreach ($repo in $repos) {
        $list = (Invoke-GitHub -Token $Token -Path "/repos/$repo/actions/runners?per_page=100").Body
        foreach ($runner in @($list.runners | Where-Object { $_.name -like 'tt-pc-*' -and $_.status -eq 'offline' })) {
            Invoke-GitHub -Token $Token -Method DELETE -Path "/repos/$repo/actions/runners/$($runner.id)" | Out-Null
        }
    }
}

$token = Read-PcToken -Name tt-pc-runner
Remove-OfflineRunners $token
$backoff = @(30, 60, 120, 300)
$failures = 0
while ($true) {
    try {
        if (Test-Path (Join-Path $root 'pause')) { Write-TtCiLog $log 'pause flag set: no new job'; Start-Sleep 30; continue }
        $repoInfo = Invoke-GitHub -Token $token -Path "/repos/$website"
        if ($repoInfo.Status -eq 200 -and -not $repoInfo.Body.private) { Write-TtCiLog $log 'website repo is not private: waiting'; Start-Sleep 600; continue }

        $config = Read-TtCiConfig
        $prepared = Measure-Command { Initialize-Slot $config }
        $repo = (Get-QueuedJobs $token | ConvertTo-Json -Depth 6 -Compress | node $pickRepo) | Select-Object -First 1
        if (-not $repo) { $repo = $website }
        $name = "tt-pc-$Slot-$(Get-Date -Format yyyyMMddHHmmss)"
        $jit = Invoke-GitHub -Token $token -Method POST -Path "/repos/$repo/actions/runners/generate-jitconfig" -Body @{ name = $name; runner_group_id = 1; labels = $labelsFor[$repo] }
        if ($jit.Status -ne 201) { throw "generate-jitconfig for $repo answered HTTP $($jit.Status)." }

        # The JIT config is the only secret that enters WSL; it registers one runner for one job.
        $started = Get-Date
        $process = Start-Process -PassThru -NoNewWindow -FilePath wsl.exe -ArgumentList @('-d', $distro, '-u', 'runner', '--cd', '/home/runner/actions-runner', '--', './run.sh', '--jitconfig', $jit.Body.encoded_jit_config)
        $runnerId = $jit.Body.runner.id
        while (-not $process.HasExited) {
            Start-Sleep 30
            $busy = (Invoke-GitHub -Token $token -Path "/repos/$repo/actions/runners/$runnerId").Body.busy
            if (-not $busy -and ((Get-Date) - $started).TotalMinutes -ge 10) {
                # Idle 10 minutes: free the slot for the other repo, only if GitHub takes the runner back first.
                $deleted = Invoke-GitHub -Token $token -Method DELETE -Path "/repos/$repo/actions/runners/$runnerId"
                if ($deleted.Status -eq 204) { wsl --terminate $distro | Out-Null; $process.WaitForExit(); Write-TtCiLog $log "idle runner $name removed"; break }
                $started = Get-Date
            }
        }
        $script:jobsSinceReload++
        Write-TtCiLog $log ("repo=$repo runner=$name prepareSec={0:n0} jobSec={1:n0} exit={2}" -f $prepared.TotalSeconds, ((Get-Date) - $started).TotalSeconds, $process.ExitCode)
        $failures = 0
    } catch {
        Write-TtCiLog $log "error: $($_.Exception.Message)"
        Start-Sleep $backoff[[math]::Min($failures, $backoff.Count - 1)]
        $failures++
    }
}
