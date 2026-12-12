# Explicit modes, all as the current user (docs/operations/pc-ci.md "Runner trên PC"):
#   -CheckOnly            start the runner once in a fresh folder, no GitHub call;
#   -CurrentUser          one probe job of pc-ci-local-probe.yml for the checked-out SHA;
#   -CurrentUser -Serve   the serve loop: every 20 seconds take the oldest queued job that pick-job.mjs accepts (ci.yml or
#                         docs.yml, started by the owner, label tt-pc-<run>-<attempt>) with a JIT runner for that one label.
param([Parameter(Mandatory)][ValidateRange(1, 8)][int]$Slot, [switch]$CheckOnly, [switch]$CurrentUser, [switch]$Serve)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

if (-not ($CurrentUser -or $CheckOnly)) { throw 'Specify -CurrentUser or -CheckOnly.' }
if ($Serve -and ($CheckOnly -or -not $CurrentUser)) { throw 'Serve runs jobs as the current user: use -CurrentUser -Serve.' }
$root = Get-TtCiRoot
$slotRoot = Join-Path $root "slot$Slot"
# Every run works in a fresh child folder of the slot (New-SlotRun); the functions below read $slotDir from their caller.
$slotDir = $slotRoot
$runtime = Join-Path $root 'runtime'
$log = "slot$Slot"
$git = 'C:\Program Files\Git'
# PowerShell 7 from the Store starts only through the user's app execution alias, not from $PSHOME (WindowsApps); the alias
# folder goes last, so its bash.exe (WSL) and python.exe stub never win over Git Bash and the machine's Python.
$aliases = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Microsoft\WindowsApps'
$runnerPath = "$git\bin;$git\usr\bin;$([Environment]::GetEnvironmentVariable('Path', 'Machine'));$aliases"
# Folders a job must not list or write: the owner's profile and tokens, every other fixed drive root, the pinned code,
# merge-gate state, logs and the other slots.
function Get-DeniedPaths {
    $drives = Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.DeviceID -ne $env:SystemDrive } | ForEach-Object { "$($_.DeviceID)\" }
    $others = 1..8 | Where-Object { $_ -ne $Slot } | ForEach-Object { Join-Path $root "slot$_" }
    @($HOME, (Join-Path $HOME '.truongthinh')) + @($drives) + @('bin', 'gate', 'logs' | ForEach-Object { Join-Path $root $_ }) + @($others)
}

# Start-Process -Credential can lose ExitCode and inherit the owner's environment.
function Start-SlotProcess([string]$File, [string[]]$Arguments, [switch]$Capture) {
    $info = [Diagnostics.ProcessStartInfo]::new($File)
    if (-not $CurrentUser) {
        $info.UserName = "tt-ci-$Slot"
        $info.Domain = $env:COMPUTERNAME
        $info.Password = (Get-SlotCredential $Slot).Password
    }
    $info.WorkingDirectory = Join-Path $slotDir 'runner'
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $Capture.IsPresent
    $info.Environment.Clear()
    foreach ($pair in [Environment]::GetEnvironmentVariables('Machine').GetEnumerator()) {
        $info.Environment[$pair.Key] = $pair.Value
    }
    # Windows supplies these on logon, outside the machine environment registry key.
    foreach ($key in 'SystemRoot', 'SystemDrive', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'COMPUTERNAME', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS') {
        $value = [Environment]::GetEnvironmentVariable($key)
        if ($value) { $info.Environment[$key] = $value }
    }
    $info.Environment['APPDATA'] = Join-Path $slotDir 'home\AppData\Roaming'
    $info.Environment['LOCALAPPDATA'] = Join-Path $slotDir 'home\AppData\Local'
    $info.Environment['USERNAME'] = if ($CurrentUser) { $env:USERNAME } else { $info.UserName }
    $info.Environment['USERDOMAIN'] = if ($CurrentUser) { $env:USERDOMAIN } else { $info.Domain }
    $info.Environment['PATH'] = $runnerPath
    $info.Environment['TEMP'] = $info.Environment['TMP'] = Join-Path $slotDir 'home\temp'
    $info.Environment['USERPROFILE'] = $info.Environment['HOME'] = Join-Path $slotDir 'home'
    foreach ($arg in $Arguments) { $info.ArgumentList.Add($arg) }
    [Diagnostics.Process]::Start($info)
}

function Initialize-Slot {
    if (-not (Test-Path (Join-Path $runtime 'runner\run.cmd'))) { throw "No runner in $runtime; run build-runtime.ps1 first." }
    $runner = Join-Path $slotDir 'runner'
    Copy-Item -Recurse (Join-Path $runtime 'runner') $runner
    $home_ = Join-Path $slotDir 'home'
    foreach ($dir in 'AppData\Roaming', 'AppData\Local', 'temp') { New-Item -ItemType Directory -Force (Join-Path $home_ $dir) | Out-Null }
    # The runner reads .env and .path at start and passes them to every step. Git Bash comes first on PATH, so `bash` is
    # never the WSL launcher; Git stops looking for a repository at the slot and accepts paths over 260 characters (the job
    # folder is deep and type-diff.mjs checks out the base in a worktree below it); the browsers are the runtime's, read only.
    Set-Content (Join-Path $runner '.path') $runnerPath
    Set-Content (Join-Path $runner '.env') @(
        "HOME=$home_", "USERPROFILE=$home_", "APPDATA=$home_\AppData\Roaming", "LOCALAPPDATA=$home_\AppData\Local",
        "TEMP=$home_\temp", "TMP=$home_\temp", "GIT_CEILING_DIRECTORIES=$slotDir",
        'GIT_CONFIG_COUNT=1', 'GIT_CONFIG_KEY_0=core.longpaths', 'GIT_CONFIG_VALUE_0=true',
        "PLAYWRIGHT_BROWSERS_PATH=$runtime\ms-playwright", 'TT_CI_BROWSERS_READONLY=1'
    )
    if ($CurrentUser) { return }
    $check = Join-Path $slotDir 'check-isolation.ps1'
    Copy-Item (Join-Path $PSScriptRoot 'check-isolation.ps1') $check
    $arguments = @('-NoProfile', '-NonInteractive', '-File', $check, '-Allowed', $slotDir, '-ReadOnly', $runtime, '-ExpectedUser', "$env:COMPUTERNAME\tt-ci-$Slot", '-Denied') + @(Get-DeniedPaths)
    $probe = Start-SlotProcess -File (Join-Path $PSHOME 'pwsh.exe') -Arguments $arguments -Capture
    try {
        $output = $probe.StandardOutput.ReadToEnd()
        $probe.WaitForExit()
        if ($probe.ExitCode -ne 0 -or $output -notmatch '^isolation: ok as ') { throw "check-isolation failed ($($probe.ExitCode)): $output" }
        if ($CheckOnly) { Write-Host $output.Trim() }
    } finally { $probe.Dispose() }
    Remove-Item -LiteralPath $check
}

# Waits for the runner's one job. Errors while polling never leave the loop: only the runner's exit, or a DELETE that
# GitHub confirmed with 204, ends the wait.
function Wait-Runner($process, [string]$Token, [string]$Repo, $RunnerId, [string]$Name, [int]$IdleMinutes = 10) {
    $idleSince = Get-Date
    while (-not $process.HasExited) {
        Start-Sleep 30
        try {
            $busy = (Invoke-GitHub -Token $Token -Path "/repos/$Repo/actions/runners/$RunnerId").Body.busy
            if ($busy) { $idleSince = Get-Date; continue }
            $paused = Test-Path (Join-Path $root 'pause')
            if ($paused -or ((Get-Date) - $idleSince).TotalMinutes -ge $IdleMinutes) {
                $deleted = Invoke-GitHub -Token $Token -Method DELETE -Path "/repos/$Repo/actions/runners/$RunnerId"
                if ($deleted.Status -eq 204) {
                    $process.Kill($true)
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

# Use the existing runner token in the parent only. No PR code or extra repositories are selected here.
function Invoke-CurrentJob {
    $sha = git -C $PSScriptRoot rev-parse HEAD
    if ($LASTEXITCODE -or $sha -notmatch '^[a-f0-9]{40}$') { throw 'Expected a checkout.' }
    $repo = 'advertruongthinh-code/TruongThinhWebsite'
    $token = Read-PcToken -Name tt-pc-runner
    $meta = Invoke-GitHub -Token $token -Path "/repos/$repo"
    if ($meta.Status -ne 200 -or $meta.Body.private -ne $true) { throw 'Private repository required.' }
    $branch = git -C $PSScriptRoot branch --show-current
    if (-not $branch) { throw 'Expected a named branch.' }
    # The registration token has Administration but no Actions read access.
    $queue = gh api "repos/$repo/actions/runs?status=queued&head_sha=$sha" | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'Cannot query queue.' }
    $matchesFound = @(
        foreach ($run in $queue.workflow_runs) {
            if ($run.head_sha -ne $sha -or $run.head_branch -ne $branch -or $run.head_repository.full_name -ne $repo) { continue }
            if ($run.path -ne '.github/workflows/pc-ci-local-probe.yml' -or $run.event -notin 'push', 'workflow_dispatch') { continue }
            $label = "tt-local-$sha-$($run.id)-$($run.run_attempt)"
            $jobs = gh api "repos/$repo/actions/runs/$($run.id)/jobs" | ConvertFrom-Json
            if ($LASTEXITCODE) { throw 'Cannot query jobs.' }
            if ($jobs.total_count -eq 1) {
                $jobs.jobs | Where-Object { $_.name -eq 'test-runner' -and $_.status -eq 'queued' -and $_.labels.Count -eq 1 -and $_.labels[0] -eq $label }
            }
        }
    )
    if ($matchesFound.Count -ne 1) { throw "Expected one queued test-runner probe for $sha." }
    $label = $matchesFound[0].labels[0]
    $name = "tt-local-$([guid]::NewGuid())"
    $jit = Invoke-GitHub -Token $token -Method POST -Path "/repos/$repo/actions/runners/generate-jitconfig" -Body @{ name = $name; runner_group_id = 1; labels = @($label) }
    if ($jit.Status -ne 201) { throw "JIT request failed (HTTP $($jit.Status))." }
    $id = $jit.Body.runner.id
    try {
        $listener = Join-Path $slotDir 'runner\bin\Runner.Listener.exe'
        $worker = Start-SlotProcess -File $listener -Arguments @('run', '--jitconfig', $jit.Body.encoded_jit_config)
        Wait-Runner $worker $token $repo $id $name
        if ($worker.ExitCode -ne 0) { throw "Runner exited with $($worker.ExitCode)." }
        $result = gh api "repos/$repo/actions/jobs/$($matchesFound[0].id)" | ConvertFrom-Json
        if ($LASTEXITCODE -or $result.runner_name -ne $name -or $result.conclusion -ne 'success') { throw 'Job success not confirmed.' }
        Write-Host "Job passed: $($result.html_url)"
    } finally {
        $remaining = Invoke-GitHub -Token $token -Path "/repos/$repo/actions/runners/$id"
        if ($remaining.Status -eq 200 -and $remaining.Body.busy -eq $false) {
            $null = Invoke-GitHub -Token $token -Method DELETE -Path "/repos/$repo/actions/runners/$id"
        }
    }
}

# A fresh folder under the slot for one check or one job, and its removal. Only a direct child named check-<guid> or
# job-<guid> of a slot that is not a link is ever removed.
function New-SlotRun([string]$Prefix) {
    if (-not (Test-Path -LiteralPath $slotRoot -PathType Container)) { throw 'Create the slot first.' }
    $parent = Get-Item -LiteralPath $slotRoot
    if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing a linked slot.' }
    (New-Item -ItemType Directory -Path (Join-Path $parent.FullName "$Prefix-$([guid]::NewGuid())")).FullName
}

function Remove-SlotRun([string]$Dir) {
    $item = Get-Item -LiteralPath $Dir
    $parent = Get-Item -LiteralPath $slotRoot
    if ($item.Parent.FullName -ne $parent.FullName -or $item.Name -notmatch '^(check|job)-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' -or
        ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing unexpected probe cleanup path.'
    }
    Remove-Item -LiteralPath $item.FullName -Recurse -Force
}

# The serve loop's view of the queue for pick-job.mjs: runs that are queued or in progress with a queued job, their jobs
# (current attempt) and, for a PR run, who opened the PR. Read with the owner's gh login: tt-pc-runner cannot read Actions.
function Get-ServeQueue([string]$Repo, [string[]]$Claimed, [int]$HeavyRunning, [int]$MaxHeavy) {
    $all = foreach ($status in 'queued', 'in_progress') {
        $page = gh api "repos/$Repo/actions/runs?status=$status&per_page=50" | ConvertFrom-Json
        if ($LASTEXITCODE) { throw "Cannot read $status runs." }
        $page.workflow_runs
    }
    $runs = foreach ($run in @($all | Sort-Object id -Unique)) {
        $jobs = gh api "repos/$Repo/actions/runs/$($run.id)/attempts/$($run.run_attempt)/jobs?per_page=100" | ConvertFrom-Json
        if ($LASTEXITCODE) { throw "Cannot read the jobs of run $($run.id)." }
        $queued = @($jobs.jobs | Where-Object { $_.status -eq 'queued' })
        if (-not $queued.Count) { continue }
        $author = $null
        if ($run.event -eq 'pull_request' -and @($run.pull_requests).Count -eq 1) {
            $pull = gh api "repos/$Repo/pulls/$($run.pull_requests[0].number)" | ConvertFrom-Json
            if ($LASTEXITCODE) { throw "Cannot read PR #$($run.pull_requests[0].number)." }
            $author = $pull.user.login
        }
        [ordered]@{
            id = $run.id; run_attempt = $run.run_attempt; path = $run.path; event = $run.event; head_branch = $run.head_branch; pr_author = $author
            repository = @{ full_name = $run.repository.full_name }; head_repository = @{ full_name = $run.head_repository.full_name }
            actor = @{ login = $run.actor.login }; triggering_actor = @{ login = $run.triggering_actor.login }
            jobs = @($queued | ForEach-Object { [ordered]@{ id = $_.id; name = $_.name; status = $_.status; labels = @($_.labels); created_at = $_.created_at } })
        }
    }
    ConvertTo-Json -Depth 8 -Compress -InputObject ([ordered]@{ repo = $Repo; owner = $Repo.Split('/')[0]; claimed = @($Claimed); heavyRunning = $HeavyRunning; maxHeavy = $MaxHeavy; runs = @($runs) })
}

# Slots serve in parallel, one loop each. Between picking a job and its runner taking it, the job still shows as queued, so a
# loop claims it with a file in claims\ that only one loop can create; the other loops skip claimed jobs. A claim is removed
# when its job ends, and one older than 90 minutes (a loop that was killed) is dropped.
$claims = Join-Path $root 'claims'
function Get-Claims {
    New-Item -ItemType Directory -Force $claims | Out-Null
    foreach ($file in Get-ChildItem -LiteralPath $claims -File) {
        if ($file.LastWriteTime -lt (Get-Date).AddMinutes(-90)) { Remove-Item -LiteralPath $file.FullName -Force -ErrorAction SilentlyContinue }
        elseif ($file.Name -match '^\d+$') { $file.Name }
    }
}
# A claim file holds "heavy" for a browser-suite job, so the loops can count how many run (pick-job.mjs, maxHeavy).
function New-Claim($JobId, [bool]$Heavy) {
    try {
        $stream = [IO.File]::Open((Join-Path $claims "$JobId"), [IO.FileMode]::CreateNew)
        if ($Heavy) { $bytes = [Text.Encoding]::ASCII.GetBytes('heavy'); $stream.Write($bytes, 0, $bytes.Length) }
        $stream.Dispose(); $true
    } catch [IO.IOException] { $false }
}
function Get-HeavyCount { @(Get-ChildItem -LiteralPath $claims -File | Where-Object { (Get-Content -Raw -LiteralPath $_.FullName -ErrorAction SilentlyContinue) -eq 'heavy' }).Count
}

# One accepted job: a JIT runner whose only label is the job's run label, in a fresh folder, removed when it is done.
function Invoke-ServeJob([string]$Token, [string]$Repo, $Job) {
    $slotDir = New-SlotRun 'job'
    try {
        Initialize-Slot
        $name = "tt-pc-$([guid]::NewGuid())"
        # The work folder stays in the slot between jobs (slot<n>\work, relative to the runner in slot<n>\job-<guid>\runner):
        # actions/checkout then fetches only what changed instead of cloning about 1.5 GB per job, which took up to 14
        # minutes with four slots cloning at once. Checkout resets and cleans the tree (clean: true) before each job.
        $jit = Invoke-GitHub -Token $Token -Method POST -Path "/repos/$Repo/actions/runners/generate-jitconfig" -Body @{ name = $name; runner_group_id = 1; labels = @($Job.label); work_folder = '..\..\work' }
        if ($jit.Status -ne 201) { throw "JIT request failed (HTTP $($jit.Status))." }
        $id = $jit.Body.runner.id
        Write-TtCiLog $log "run $($Job.run_id): $($Job.name) starts on $name"
        try {
            $listener = Join-Path $slotDir 'runner\bin\Runner.Listener.exe'
            $worker = Start-SlotProcess -File $listener -Arguments @('run', '--jitconfig', $jit.Body.encoded_jit_config)
            Wait-Runner $worker $Token $Repo $id $name -IdleMinutes 3
            $result = gh api "repos/$Repo/actions/jobs/$($Job.job_id)" | ConvertFrom-Json
            Write-TtCiLog $log "run $($Job.run_id): $($Job.name) on $($result.runner_name) ended $($result.status) $($result.conclusion), runner exit $($worker.ExitCode)"
        } finally {
            $remaining = Invoke-GitHub -Token $Token -Path "/repos/$Repo/actions/runners/$id"
            if ($remaining.Status -eq 200 -and $remaining.Body.busy -eq $false) {
                $null = Invoke-GitHub -Token $Token -Method DELETE -Path "/repos/$Repo/actions/runners/$id"
            }
        }
    } finally {
        # The runner may hold a file for a moment after it exits; a folder left behind never blocks the next job.
        try { Start-Sleep 2; Remove-SlotRun $slotDir } catch { Write-TtCiLog $log "job folder kept: $slotDir ($($_.Exception.Message))" }
    }
}

# The serve loop. One loop per slot (a named mutex); a pause file holds it without exiting, so deleting the file resumes.
# A refused run is logged once per reason; errors are logged and the loop goes on.
function Invoke-Serve {
    $repo = 'advertruongthinh-code/TruongThinhWebsite'
    $token = Read-PcToken -Name tt-pc-runner
    $pick = Join-Path $PSScriptRoot 'pick-job.mjs'
    $mutex = [Threading.Mutex]::new($false, "Local\tt-ci-serve-slot$Slot")
    if (-not $mutex.WaitOne(0)) { throw "A serve loop already runs on slot $Slot." }
    $said = @{}
    $state = ''
    try {
        Write-TtCiLog $log "serve loop started on slot $Slot"
        while ($true) {
            try {
                if (Test-Path (Join-Path $root 'pause')) {
                    if ($state -ne 'paused') { Write-TtCiLog $log 'paused: delete the pause file to resume' }
                    $state = 'paused'
                } else {
                    $meta = Invoke-GitHub -Token $token -Path "/repos/$repo"
                    if ($meta.Status -ne 200 -or $meta.Body.private -ne $true) {
                        if ($state -ne 'public') { Write-TtCiLog $log 'repository is not private (or unreadable): no job is served' }
                        $state = 'public'
                    } else {
                        $state = ''
                        $answer = Get-ServeQueue $repo @(Get-Claims) (Get-HeavyCount) ([int](Read-TtCiConfig).heavy) | node $pick
                        if ($LASTEXITCODE) { throw 'pick-job.mjs failed.' }
                        $choice = $answer | ConvertFrom-Json
                        foreach ($refused in @($choice.refused)) {
                            if ($said["$($refused.run_id)"] -ne $refused.reason) { Write-TtCiLog $log "run $($refused.run_id) refused: $($refused.reason)" }
                            $said["$($refused.run_id)"] = $refused.reason
                        }
                        if ($choice.job -and (New-Claim $choice.job.job_id ([bool]$choice.job.heavy))) {
                            try { Invoke-ServeJob $token $repo $choice.job }
                            finally { Remove-Item -LiteralPath (Join-Path $claims "$($choice.job.job_id)") -Force -ErrorAction SilentlyContinue }
                            continue
                        }
                    }
                }
            } catch {
                Write-TtCiLog $log "serve error: $($_.Exception.Message)"
            }
            Start-Sleep 20
        }
    } finally {
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
}

if ($CheckOnly -or $CurrentUser) {
    if ($CurrentUser) {
        $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
        if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run without elevation.' }
        if (-not $Serve -and (Test-Path (Join-Path $root 'pause'))) { throw 'Runner paused.' }
    }
    if ($Serve) {
        if (-not (Test-Path -LiteralPath $slotRoot -PathType Container)) { throw 'Create the slot first.' }
        Invoke-Serve
        return
    }
    $slotDir = New-SlotRun 'check'
    try {
        Initialize-Slot
        $listener = Join-Path $slotDir 'runner\bin\Runner.Listener.exe'
        $version = Start-SlotProcess -File $listener -Arguments @('--version') -Capture
        $reported = $version.StandardOutput.ReadToEnd().Trim()
        $version.WaitForExit()
        Write-Host "Runner version: $reported"
        if ($version.ExitCode -ne 0) { throw "Runner version check failed ($($version.ExitCode))." }
        if ($CurrentUser -and -not $CheckOnly) { Invoke-CurrentJob }
    } finally {
        Remove-SlotRun $slotDir
    }
    if ($CheckOnly) { Write-Host "Slot $Slot passed startup. No registration." }
    return
}
