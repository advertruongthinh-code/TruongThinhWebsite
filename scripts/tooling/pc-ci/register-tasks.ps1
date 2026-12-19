# Registers the PC CI tasks (scripts/tooling/pc-ci/README.md "Không cửa sổ"). install-tasks.ps1 starts this copy from the pinned
# folder, elevated, because Windows lets only an administrator register a task that runs "whether the user is logged on or
# not" (logon type S4U). The tasks themselves run as the owner's user in session 0, and start-limited.ps1 runs each script
# without administrator rights: no window a job opens, a console the runner allocates after it cancels a step included,
# can reach the owner's desktop.
#   pwsh -File register-tasks.ps1 -Pwsh <pwsh.exe> -Slots <n> -User <DOMAIN\user>
param([Parameter(Mandatory)][string]$Pwsh, [Parameter(Mandatory)][ValidateRange(1, 8)][int]$Slots, [Parameter(Mandatory)][string]$User)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'pc-ci.psm1') -Force
try {
    # S4U keeps the user's own token, so the DPAPI token files and the gh login still open while the owner is logged on; the
    # tasks start at that logon.
    $principal = New-ScheduledTaskPrincipal -UserId $User -LogonType S4U -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
    $logon = New-ScheduledTaskTrigger -AtLogOn -User $User
    # S4U gets the full administrator token even at RunLevel Limited; start-limited.ps1 drops it before the script runs.
    $limited = Join-Path $PSScriptRoot 'start-limited.ps1'
    $action = { param($file, $arguments) New-ScheduledTaskAction -Execute $Pwsh -Argument "-NoProfile -NonInteractive -File `"$limited`" -Script $file -Arguments `"$arguments`"" }
    Register-ScheduledTask -Force -TaskName 'TT CI merge gate' -Action (& $action 'merge-gate.ps1' '') -Principal $principal -Trigger $logon -Settings $settings | Out-Null
    $runners = foreach ($n in 1..$Slots) {
        Register-ScheduledTask -Force -TaskName "TT CI runner $n" -Action (& $action 'runner-slot.ps1' "-Slot $n -CurrentUser -Serve") -Principal $principal -Trigger $logon -Settings $settings | Out-Null
        "TT CI runner $n"
    }
    # The single-slot task of the first PC pin, and slots above the configured count.
    foreach ($task in @(Get-ScheduledTask -TaskName 'TT CI runner*' -ErrorAction SilentlyContinue)) {
        if ($task.TaskName -notin $runners) { Stop-ScheduledTask -TaskName $task.TaskName -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $task.TaskName -Confirm:$false }
    }
    $weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 3am
    Register-ScheduledTask -Force -TaskName 'TT CI runtime' -Action (& $action 'build-runtime.ps1' '') -Principal $principal -Trigger $weekly -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable) | Out-Null
    # The WSL design's image task, if an earlier pin registered it.
    if (Get-ScheduledTask -TaskName 'TT CI image' -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName 'TT CI image' -Confirm:$false }
    Write-TtCiLog install "registered merge gate, $Slots runner slot(s) and weekly runtime as S4U tasks of $User"
} catch {
    Write-TtCiLog install "task registration failed: $($_.Exception.Message)"
    exit 1
}
