# Starts a pinned PC CI script without administrator rights and waits for it (scripts/tooling/pc-ci/README.md "Không cửa sổ").
# The tasks run as S4U, which gets the owner's full token: Windows splits an administrator's token only at an interactive
# logon. This drops it to what a standard user has (the Safer "Normal User" level: Administrators deny-only, no admin
# privileges, medium integrity), then runs the script with that token, so the serve loop, the runner and every job stay
# non-elevated. Same user and logon, so the DPAPI token files and the gh login still open.
#   pwsh -File start-limited.ps1 -Script <script.ps1 in this folder> [-Arguments '<its arguments>']
param([Parameter(Mandatory)][ValidatePattern('^[\w-]+\.ps1$')][string]$Script, [ValidatePattern('^[\w -]*$')][string]$Arguments = '')
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class TtCiLimited {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StartupInfo {
        public int cb; public string lpReserved, lpDesktop, lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInformation { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
    [StructLayout(LayoutKind.Sequential)]
    struct MandatoryLabel { public IntPtr Sid; public uint Attributes; }

    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SaferCreateLevel(uint scope, uint level, uint flags, out IntPtr handle, IntPtr reserved);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SaferComputeTokenFromLevel(IntPtr level, IntPtr inToken, out IntPtr outToken, uint flags, IntPtr reserved);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SaferCloseLevel(IntPtr handle);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSidToSid(string sid, out IntPtr psid);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetTokenInformation(IntPtr token, int infoClass, ref MandatoryLabel info, int length);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcessAsUser(IntPtr token, string application, System.Text.StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
        bool inheritHandles, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInformation info);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
    [DllImport("advapi32.dll")] static extern int GetLengthSid(IntPtr sid);

    const uint SaferScopeUser = 2, SaferLevelNormalUser = 0x20000, SaferLevelOpen = 1;
    const int TokenIntegrityLevel = 25;
    const uint GroupIntegrity = 0x20, CreateNoWindow = 0x08000000, Infinite = 0xFFFFFFFF;

    static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }

    // Runs commandLine with the calling user's token at the Normal User level and medium integrity; returns its exit code.
    public static int Run(string application, string commandLine, string directory) {
        IntPtr level, token, sid;
        Check(SaferCreateLevel(SaferScopeUser, SaferLevelNormalUser, SaferLevelOpen, out level, IntPtr.Zero));
        try { Check(SaferComputeTokenFromLevel(level, IntPtr.Zero, out token, 0, IntPtr.Zero)); }
        finally { SaferCloseLevel(level); }
        try {
            Check(ConvertStringSidToSid("S-1-16-8192", out sid));
            try {
                var label = new MandatoryLabel { Sid = sid, Attributes = GroupIntegrity };
                Check(SetTokenInformation(token, TokenIntegrityLevel, ref label, Marshal.SizeOf(typeof(MandatoryLabel)) + GetLengthSid(sid)));
            } finally { LocalFree(sid); }
            var startup = new StartupInfo { cb = Marshal.SizeOf(typeof(StartupInfo)) };
            ProcessInformation info;
            Check(CreateProcessAsUser(token, application, new System.Text.StringBuilder(commandLine), IntPtr.Zero, IntPtr.Zero, false, CreateNoWindow,
                IntPtr.Zero, directory, ref startup, out info));
            try {
                WaitForSingleObject(info.hProcess, Infinite);
                uint code;
                Check(GetExitCodeProcess(info.hProcess, out code));
                return unchecked((int)code);
            } finally { CloseHandle(info.hThread); CloseHandle(info.hProcess); }
        } finally { CloseHandle(token); }
    }
}
'@

$target = Join-Path $PSScriptRoot $Script
if (-not (Test-Path -LiteralPath $target)) { throw "No script $Script next to start-limited.ps1." }
# Not this process's own path: a Store pwsh starts only through its app execution alias, never from its package folder.
$pwsh = @((Join-Path $env:ProgramFiles 'PowerShell\7\pwsh.exe'), (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Microsoft\WindowsApps\pwsh.exe')) |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $pwsh) { throw 'PowerShell 7 not found.' }
exit [TtCiLimited]::Run($pwsh, "`"$pwsh`" -NoProfile -NonInteractive -File `"$target`" $Arguments", $PSScriptRoot)
