# Pins the PC scripts and merge-gate's import closure from a reviewed commit, then registers the Windows tasks
# (docs/operations/pc-ci.md "Code ghim"). The tasks run only the copy in E:\tt-ci\bin\<sha>\, so a push to main cannot
# change the code that holds the PC tokens. The slot tasks run elevated (they stop the CI users' processes), so run this
# from an elevated PowerShell in a checkout of the repo:
#   pwsh -File scripts\tooling\pc-ci\install-tasks.ps1 -Commit <merge sha> [-NoTasks]
param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit, [switch]$NoTasks)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force

$website = 'advertruongthinh-code/TruongThinhWebsite'
$repoDir = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$root = Get-TtCiRoot
$token = Read-PcToken -Name tt-pc-gate

# 1. The commit is reviewed work on main: an ancestor of origin/main, the merge commit of a merged PR whose head had
#    static-release and qa-docs green and whose description carries "Review: pass <SHA> <link>".
git -C $repoDir fetch origin main | Out-Null
git -C $repoDir merge-base --is-ancestor $Commit origin/main
if ($LASTEXITCODE) { throw "$Commit is not on origin/main." }
$pr = @((Invoke-GitHub -Token $token -Path "/repos/$website/commits/$Commit/pulls").Body | Where-Object { $_.merge_commit_sha -eq $Commit -and $_.merged_at }) | Select-Object -First 1
if (-not $pr) { throw "$Commit is not the merge commit of a merged PR." }
$runs = (Invoke-GitHub -Token $token -Path "/repos/$website/commits/$($pr.head.sha)/check-runs?filter=all&per_page=100").Body.check_runs |
    Where-Object { $_.app.slug -eq 'github-actions' } | Sort-Object id
foreach ($check in 'static-release', 'qa-docs') {
    $latest = $runs | Where-Object { $_.name -eq $check } | Select-Object -Last 1
    if ($latest.conclusion -ne 'success') { throw "PR #$($pr.number): $check is not green on its head." }
}
# The review must name the head that was merged (the body is the author's text; the link is for a person to check).
$reviewed = [regex]::Matches($pr.body, '(?m)^Review: pass ([0-9a-f]{7,40}) https://\S+') | ForEach-Object { $_.Groups[1].Value }
if (-not ($reviewed | Where-Object { $pr.head.sha.StartsWith($_) })) { throw "PR #$($pr.number) has no 'Review: pass <head SHA> <link>' line for its merged head." }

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

# 4. Tasks for the current user, at logon, restarted after a minute on failure, no time limit. Slots run with the highest
#    privileges: Stop-SlotProcesses reads the processes of the CI users.
$pc = Join-Path $bin 'scripts\tooling\pc-ci'
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
$logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$elevated = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest
$action = { param($file, $arguments) New-ScheduledTaskAction -Execute 'pwsh.exe' -Argument "-NoProfile -WindowStyle Hidden -File `"$(Join-Path $pc $file)`" $arguments" }
Register-ScheduledTask -Force -TaskName 'TT CI merge gate' -Action (& $action 'merge-gate.ps1' '') -Trigger $logon -Settings $settings | Out-Null
$slots = [int](Read-TtCiConfig).slots
foreach ($n in 1..8) {
    if ($n -le $slots) {
        Register-ScheduledTask -Force -TaskName "TT CI slot $n" -Action (& $action 'runner-slot.ps1' "-Slot $n") -Trigger $logon -Principal $elevated -Settings $settings | Out-Null
    } elseif (Get-ScheduledTask -TaskName "TT CI slot $n" -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName "TT CI slot $n" -Confirm:$false
    }
}
$weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 3am
Register-ScheduledTask -Force -TaskName 'TT CI runtime' -Action (& $action 'build-runtime.ps1' '') -Trigger $weekly -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable) | Out-Null
# The WSL design's image task, if an earlier pin registered it.
if (Get-ScheduledTask -TaskName 'TT CI image' -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName 'TT CI image' -Confirm:$false }
# Register does not restart a running task: restart the loops so they run the new pin now, not at the next logon. A slot
# restart would cut its job, so the slots first get the pause flag: they take no new job and delete their idle runner (only
# after GitHub's 204). The restart waits until no tt-pc runner is online at all, at most 4 hours.
Stop-ScheduledTask -TaskName 'TT CI merge gate' -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName 'TT CI merge gate'
$pause = Join-Path $root 'pause'
$ownPause = -not (Test-Path $pause)
if ($ownPause) { New-Item -ItemType File $pause | Out-Null }
$runnerToken = Read-PcToken -Name tt-pc-runner
$deadline = (Get-Date).AddHours(4)
do {
    $busy = @(foreach ($repo in $website, 'advertruongthinh-code/PrintWork') {
        (Invoke-GitHub -Token $runnerToken -Path "/repos/$repo/actions/runners?per_page=100").Body.runners | Where-Object { $_.name -like 'tt-pc-*' -and $_.status -eq 'online' }
    })
    if ($busy.Count) { Write-TtCiLog install "waiting for $($busy.Count) online runner(s) to finish before restarting the slots"; Start-Sleep 30 }
} while ($busy.Count -and (Get-Date) -lt $deadline)
if ($busy.Count) { throw "Runners still online after 4 hours; the pause flag stays. Restart the slot tasks by hand when none is online." }
foreach ($n in 1..$slots) {
    Stop-ScheduledTask -TaskName "TT CI slot $n" -ErrorAction SilentlyContinue
    Start-ScheduledTask -TaskName "TT CI slot $n"
}
if ($ownPause) { Remove-Item $pause }
Write-TtCiLog install "tasks registered and restarted: merge gate, $slots slot(s), runtime"