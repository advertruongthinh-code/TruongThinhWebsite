# Pins the PC scripts and merge-gate's import closure from a reviewed commit, then registers the Windows tasks
# (docs/operations/pc-ci.md "Code ghim"). The tasks run only the copy in E:\tt-ci\bin\<sha>\, so a push to main cannot
# change the code that holds the PC tokens. Run from a checkout of the repo:
#   pwsh -File scripts\tooling\pc-ci\install-tasks.ps1 -Commit <merge sha> [-NoTasks]
param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit, [switch]$NoTasks)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$website = 'advertruongthinh-code/TruongThinhWebsite'
$repoDir = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$root = Get-TtCiRoot
$token = Read-PcToken -Name tt-pc-gate

# 1. The commit is merged work on main: an ancestor of origin/main, the merge commit of a merged PR whose head had
#    static-release and qa-docs green (no review line since ops#81).
git -C $repoDir fetch origin main | Out-Null
git -C $repoDir merge-base --is-ancestor $Commit origin/main
if ($LASTEXITCODE) { throw "$Commit is not on origin/main." }
$pr = @((Invoke-GitHub -Token $token -Path "/repos/$website/commits/$Commit/pulls").Body | Where-Object { $_.merge_commit_sha -eq $Commit -and $_.merged_at }) | Select-Object -First 1
if (-not $pr) { throw "$Commit is not the merge commit of a merged PR." }
# Read through the Actions API like merge-gate (scripts/ci/main-chain.mjs): the fine-grained token has no Checks permission,
# and a job's name is the check it reports.
$runs = (Invoke-GitHub -Token $token -Path "/repos/$website/actions/runs?head_sha=$($pr.head.sha)&per_page=100").Body.workflow_runs
$jobs = @(foreach ($run in $runs) { (Invoke-GitHub -Token $token -Path "/repos/$website/actions/runs/$($run.id)/jobs?per_page=100").Body.jobs }) | Sort-Object id
foreach ($check in 'static-release', 'qa-docs') {
    # A run cancelled or skipped after the merge (a later event on the closed PR) is no verdict; the last real one counts.
    $latest = $jobs | Where-Object { $_.name -eq $check -and $_.conclusion -notin 'cancelled', 'skipped' } | Select-Object -Last 1
    if ($latest.conclusion -ne 'success') { throw "PR #$($pr.number): $check is not green on its head." }
}

# 2. merge-gate's closure at that commit: node: modules and repo files only.
$stage = Join-Path ([System.IO.Path]::GetTempPath()) "tt-ci-$Commit"
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $stage | Out-Null
git -C $repoDir archive --format=tar -o (Join-Path $stage 'all.tar') $Commit
tar -xf (Join-Path $stage 'all.tar') -C $stage
$closure = node (Join-Path $stage 'scripts\ci\import-closure.mjs') --root $stage --no-packages scripts/ci/merge-gate.mjs | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'merge-gate.mjs imports an npm package or an unresolved file: not pinned.' }

# 3. Copy only scripts/tooling/pc-ci and the closure, then check the copy loads.
$bin = Join-Path $root "bin\$Commit"
Remove-Item -Recurse -Force $bin -ErrorAction SilentlyContinue
$paths = @('scripts/tooling/pc-ci') + @($closure.files)
git -C $repoDir archive --format=tar -o (Join-Path $stage 'pinned.tar') $Commit -- @paths
New-Item -ItemType Directory -Force $bin | Out-Null
tar -xf (Join-Path $stage 'pinned.tar') -C $bin
Remove-Item -Recurse -Force $stage
node (Join-Path $bin 'scripts\ci\merge-gate.mjs') --self-test
if ($LASTEXITCODE) { throw 'The pinned merge-gate.mjs does not load.' }

# First install: merge-gate trusts main as it is now; later rounds check every new commit from here.
$gateDir = Join-Path $root 'gate'
New-Item -ItemType Directory -Force $gateDir | Out-Null
$merged = Join-Path $gateDir 'merged.json'
if (-not (Test-Path $merged)) {
    $head = (git -C $repoDir rev-parse origin/main).Trim()
    @{ lastVerified = $head; shas = @() } | ConvertTo-Json | Set-Content $merged
}
Set-Content (Join-Path $root 'bin\current.txt') $Commit

# Keep the current copy and the two before it, so a bad pin rolls back with -Commit <older sha>.
Get-ChildItem (Join-Path $root 'bin') -Directory | Where-Object { $_.Name -match '^[0-9a-f]{40}$' } | Sort-Object LastWriteTime -Descending |
    Select-Object -Skip 3 | Remove-Item -Recurse -Force
Write-TtCiLog install "pinned $Commit (PR #$($pr.number), $($closure.files.Count) closure files)"
if ($NoTasks) { return }

# 4. Tasks for the current user, at logon, restarted after a minute on failure, no time limit, never elevated: the merge gate
#    and one serve loop per slot of config.json (runner-slot.ps1 -Slot <n> -CurrentUser -Serve), which take only the owner's
#    ci.yml and docs.yml jobs, in parallel.
$pc = Join-Path $bin 'scripts\tooling\pc-ci'
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
$logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
# Task Scheduler does not search the user's PATH: a bare pwsh.exe fails with 0x80070002. PowerShell 7 from the Store starts
# through the user's app execution alias; an installed copy is used when there is one.
$pwsh = @((Join-Path $env:ProgramFiles 'PowerShell\7\pwsh.exe'), (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Microsoft\WindowsApps\pwsh.exe')) |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $pwsh) { throw 'PowerShell 7 not found.' }
# No window: the Store pwsh ignores -WindowStyle Hidden in a task, so a headless console host starts it. Output goes to the
# log files under E:\tt-ci only.
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$action = { param($file, $arguments) New-ScheduledTaskAction -Execute $conhost -Argument "--headless `"$pwsh`" -NoProfile -File `"$(Join-Path $pc $file)`" $arguments" }
Register-ScheduledTask -Force -TaskName 'TT CI merge gate' -Action (& $action 'merge-gate.ps1' '') -Trigger $logon -Settings $settings | Out-Null
$slots = [int](Read-TtCiConfig).slots
$runners = foreach ($n in 1..$slots) {
    New-Item -ItemType Directory -Force (Join-Path $root "slot$n") | Out-Null
    Register-ScheduledTask -Force -TaskName "TT CI runner $n" -Action (& $action 'runner-slot.ps1' "-Slot $n -CurrentUser -Serve") -Trigger $logon -Settings $settings | Out-Null
    "TT CI runner $n"
}
# The single-slot task of the first PC pin, and slots above the configured count.
foreach ($task in @(Get-ScheduledTask -TaskName 'TT CI runner*' -ErrorAction SilentlyContinue)) {
    if ($task.TaskName -notin $runners) { Stop-ScheduledTask -TaskName $task.TaskName -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $task.TaskName -Confirm:$false }
}
$weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 3am
Register-ScheduledTask -Force -TaskName 'TT CI runtime' -Action (& $action 'build-runtime.ps1' '') -Trigger $weekly -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable) | Out-Null
# The WSL design's image task, if an earlier pin registered it.
if (Get-ScheduledTask -TaskName 'TT CI image' -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName 'TT CI image' -Confirm:$false }
# Restart the loops on the new pin. A job running in an old loop is cut off; GitHub marks it failed and a re-run picks it up.
# Stopping a task ends its headless console host, not always the pwsh loop under it, and a loop started by hand holds the same
# mutex: every merge-gate and serve loop process is stopped first, or the new one exits as "already running".
foreach ($task in @('TT CI merge gate') + @($runners)) { Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'" |
    Where-Object { $_.CommandLine -match 'pc-ci\\(merge-gate\.ps1|runner-slot\.ps1 .*-Serve)' } |
    ForEach-Object { taskkill /PID $_.ProcessId /T /F | Out-Null }
foreach ($task in @('TT CI merge gate') + @($runners)) { Start-ScheduledTask -TaskName $task }
Write-TtCiLog install "merge gate and $slots runner slot(s) restarted, weekly runtime registered"
