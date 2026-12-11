# One CI slot on the PC (docs/operations/pc-ci.md "Slot"): one JIT runner, one job at a time, run natively on Windows as
# the local user tt-ci-<n> (new-ci-user.ps1). Task "TT CI slot <n>" (install-tasks.ps1, elevated) starts it at logon from
# the pinned copy. Each loop:
#   1. E:\tt-ci\pause present: take no new job;
#   2. reset the slot: kill every process of tt-ci-<n>, delete E:\tt-ci\slot<n>\*, copy a fresh runner from the runtime and
#      point HOME, TEMP and the app data folders into the slot, so nothing of a job outlives it;
#   3. check-isolation.ps1 as tt-ci-<n>: any breach and no runner is registered;
#   4. pick the repo with the oldest matching queued job (pick-repo.mjs, which also names the JIT labels); that repo must
#      answer private: true, or nothing is registered (a public repo would run fork code here);
#   5. ask GitHub for a JIT config with tt-pc-runner and start run.cmd as tt-ci-<n> until its one job ends. Idle 10
#      minutes, or pause set while idle: DELETE the runner, and stop it only after GitHub answered 204, so a job already
#      given to it is never cut.
#   pwsh -File runner-slot.ps1 -Slot 1
param([Parameter(Mandatory)][ValidateRange(1, 8)][int]$Slot)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$repos = @('advertruongthinh-code/TruongThinhWebsite', 'advertruongthinh-code/PrintWork')
$root = Get-TtCiRoot
$slotDir = Join-Path $root "slot$Slot"
$runtime = Join-Path $root 'runtime'
$log = "slot$Slot"
$pickRepo = Join-Path $PSScriptRoot 'pick-repo.mjs'
$etags = @{}
$runsSeen = @{}

# Folders a job must not list or write: the owner's profile and tokens, every other fixed drive root, the pinned code,
# merge-gate state, logs and the other slots.
function Get-DeniedPaths {
    $drives = Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.DeviceID -ne $env:SystemDrive } | ForEach-Object { "$($_.DeviceID)\" }
    $others = 1..8 | Where-Object { $_ -ne $Slot } | ForEach-Object { Join-Path $root "slot$_" }
    @($HOME, (Join-Path $HOME '.truongthinh')) + @($drives) + @('bin', 'gate', 'logs' | ForEach-Object { Join-Path $root $_ }) + @($others)
}

function Initialize-Slot {
    if (-not (Test-Path (Join-Path $runtime 'runner\run.cmd'))) { throw "No runner in $runtime; run build-runtime.ps1 first." }
    Stop-SlotProcesses $Slot
    Get-ChildItem -LiteralPath $slotDir -Force | Remove-Item -Recurse -Force
    $runner = Join-Path $slotDir 'runner'
    Copy-Item -Recurse (Join-Path $runtime 'runner') $runner
    $home_ = Join-Path $slotDir 'home'
    foreach ($dir in 'AppData\Roaming', 'AppData\Local', 'temp') { New-Item -ItemType Directory -Force (Join-Path $home_ $dir) | Out-Null }
    # The runner reads .env and .path at start and passes them to every step. Git Bash comes first on PATH, so `bash` is
    # never the WSL launcher; Git stops looking for a repository at the slot; the browsers are the runtime's, read only.
    $git = 'C:\Program Files\Git'
    $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    Set-Content (Join-Path $runner '.path') "$git\bin;$git\usr\bin;$machinePath"
    Set-Content (Join-Path $runner '.env') @(
        "HOME=$home_", "USERPROFILE=$home_", "APPDATA=$home_\AppData\Roaming", "LOCALAPPDATA=$home_\AppData\Local",
        "TEMP=$home_\temp", "TMP=$home_\temp", "GIT_CEILING_DIRECTORIES=$slotDir",
        "PLAYWRIGHT_BROWSERS_PATH=$runtime\ms-playwright", 'TT_CI_BROWSERS_READONLY=1'
    )
    $check = Join-Path $slotDir 'check-isolation.ps1'
    Copy-Item (Join-Path $PSScriptRoot 'check-isolation.ps1') $check
    $out = Join-Path $slotDir 'isolation.txt'
    $arguments = @('-NoProfile', '-NonInteractive', '-File', "`"$check`"", '-Allowed', "`"$slotDir`"", '-Denied') + @((Get-DeniedPaths) | ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } })
    $probe = Start-Process -PassThru -Wait -WindowStyle Hidden -Credential (Get-SlotCredential $Slot) -WorkingDirectory $slotDir -FilePath 'pwsh.exe' -ArgumentList $arguments -RedirectStandardOutput $out
    if ($probe.ExitCode -ne 0) { throw "check-isolation failed ($($probe.ExitCode)): $((Get-Content -Raw $out -ErrorAction SilentlyContinue) -replace '\s+', ' ')" }
    Remove-Item $check, $out
}

# Queued jobs of both repos; runs read with an ETag, jobs read only for runs that changed since the last loop.
function Get-QueuedJobs([string]$Token) {
    $byRepo = @{}
    $current = @{}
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
                $current[$runKey] = $runsSeen[$runKey]
                $jobs += $runsSeen[$runKey].jobs
            }
        }
        $byRepo[$repo] = $jobs
    }
    $script:runsSeen = $current
    $byRepo
}

# Offline runners this slot left behind (a crash, a reboot); other slots clean their own.
function Remove-OfflineRunners([string]$Token) {
    foreach ($repo in $repos) {
        $list = (Invoke-GitHub -Token $Token -Path "/repos/$repo/actions/runners?per_page=100").Body
        foreach ($runner in @($list.runners | Where-Object { $_.name -like "tt-pc-$Slot-*" -and $_.status -eq 'offline' })) {
            Invoke-GitHub -Token $Token -Method DELETE -Path "/repos/$repo/actions/runners/$($runner.id)" | Out-Null
        }
    }
}

# Waits for the runner's one job. Errors while polling never leave the loop: only the runner's exit, or a DELETE that
# GitHub confirmed with 204, ends the wait.
function Wait-Runner($process, [string]$Token, [string]$Repo, $RunnerId, [string]$Name) {
    $idleSince = Get-Date
    while (-not $process.HasExited) {
        Start-Sleep 30
        try {
            $busy = (Invoke-GitHub -Token $Token -Path "/repos/$Repo/actions/runners/$RunnerId").Body.busy
            if ($busy) { $idleSince = Get-Date; continue }
            $paused = Test-Path (Join-Path $root 'pause')
            if ($paused -or ((Get-Date) - $idleSince).TotalMinutes -ge 10) {
                $deleted = Invoke-GitHub -Token $Token -Method DELETE -Path "/repos/$Repo/actions/runners/$RunnerId"
                if ($deleted.Status -eq 204) {
                    Stop-SlotProcesses $Slot
                    $process.WaitForExit()
                    Write-TtCiLog $log "idle runner $Name removed$(if ($paused) { ' (pause)' })"
                    return
                }
                $idleSince = Get-Date
            }
        } catch {
            Write-TtCiLog $log "poll error, runner kept: $($_.Exception.Message)"
        }
    }
}

$backoff = @(30, 60, 120, 300)
$failures = 0
$cleaned = $false
while ($true) {
    try {
        $token = Read-PcToken -Name tt-pc-runner
        if (-not $cleaned) { Remove-OfflineRunners $token; $cleaned = $true }
        if (Test-Path (Join-Path $root 'pause')) { Write-TtCiLog $log 'pause flag set: no new job'; Start-Sleep 30; continue }

        $prepared = Measure-Command { Initialize-Slot }
        $repo, $labels = ((Get-QueuedJobs $token | ConvertTo-Json -Depth 6 -Compress | node $pickRepo) | Select-Object -First 1) -split "`t"
        $repoInfo = Invoke-GitHub -Token $token -Path "/repos/$repo"
        if ($repoInfo.Status -ne 200 -or $repoInfo.Body.private -ne $true) {
            Write-TtCiLog $log "$repo is not confirmed private (HTTP $($repoInfo.Status)): no runner"
            Start-Sleep 600
            continue
        }
        $name = "tt-pc-$Slot-$(Get-Date -Format yyyyMMddHHmmss)"
        $jit = Invoke-GitHub -Token $token -Method POST -Path "/repos/$repo/actions/runners/generate-jitconfig" -Body @{ name = $name; runner_group_id = 1; labels = @($labels | ConvertFrom-Json) }
        if ($jit.Status -ne 201) { throw "generate-jitconfig for $repo answered HTTP $($jit.Status)." }

        # The JIT config is the only secret a job sees; it registers one runner for one job.
        $started = Get-Date
        $runner = Join-Path $slotDir 'runner'
        $process = Start-Process -PassThru -WindowStyle Hidden -Credential (Get-SlotCredential $Slot) -WorkingDirectory $runner -FilePath (Join-Path $runner 'run.cmd') -ArgumentList @('--jitconfig', $jit.Body.encoded_jit_config)
        $null = $process.Handle
        Wait-Runner $process $token $repo $jit.Body.runner.id $name
        Stop-SlotProcesses $Slot
        Write-TtCiLog $log ("repo=$repo runner=$name prepareSec={0:n0} runSec={1:n0} exit={2}" -f $prepared.TotalSeconds, ((Get-Date) - $started).TotalSeconds, $process.ExitCode)
        $failures = 0
    } catch {
        Write-TtCiLog $log "error: $($_.Exception.Message)"
        Start-Sleep $backoff[[math]::Min($failures, $backoff.Count - 1)]
        $failures++
    }
}
