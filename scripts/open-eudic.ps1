param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][ValidatePattern("^[a-zA-Z][a-zA-Z0-9 .'\u2019\-]{0,79}$")][string]$Term
)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class EudicWindow {
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
    [DllImport("user32.dll")] private static extern uint GetQueueStatus(uint flags);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint source, uint target, bool attach);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    public static bool Activate(IntPtr window) {
        SetForegroundWindow(window);
        if (GetForegroundWindow() == window) return true;

        var thread = GetCurrentThreadId();
        var foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
        if (foregroundThread == 0 || foregroundThread == thread) return false;
        GetQueueStatus(0x00FF);
        if (!AttachThreadInput(thread, foregroundThread, true)) return false;
        try {
            BringWindowToTop(window);
            SetForegroundWindow(window);
            return GetForegroundWindow() == window;
        } finally {
            AttachThreadInput(thread, foregroundThread, false);
        }
    }

    public static bool Raise(IntPtr window) {
        // Keep the existing bounds and input focus while lifting above any browser window.
        const uint flags = 0x0001 | 0x0002 | 0x0010 | 0x0040;
        if (!SetWindowPos(window, new IntPtr(-1), 0, 0, 0, 0, flags)) return false;
        return SetWindowPos(window, new IntPtr(-2), 0, 0, 0, 0, flags);
    }
}
'@

Start-Process -FilePath $Executable -ArgumentList @('-w', ('"' + $Term + '"')) -WindowStyle Normal
$targetSession = (Get-Process -Id $PID).SessionId
$deadline = [DateTime]::UtcNow.AddSeconds(5)
do {
    $target = Get-Process -Name eudic -ErrorAction SilentlyContinue | Where-Object {
        $_.SessionId -eq $targetSession -and $_.MainWindowHandle -ne 0 -and (
            $_.Path -eq $Executable -or (!$_.Path -and $_.MainWindowTitle -match '^(\u6B27\u8DEF\u8BCD\u5178|Eudic)')
        )
    } | Select-Object -First 1
    if ($target) { break }
    Start-Sleep -Milliseconds 100
} while ([DateTime]::UtcNow -lt $deadline)
if (!$target) { exit 3 }

$window = $target.MainWindowHandle
if ([EudicWindow]::IsIconic($window)) {
    [void][EudicWindow]::ShowWindowAsync($window, 9)
}
if ([EudicWindow]::Activate($window)) { exit 0 }
try {
    $shell = New-Object -ComObject WScript.Shell
    [void]$shell.AppActivate($target.Id)
    if ([EudicWindow]::GetForegroundWindow() -eq $window) { exit 0 }
} catch {
    # Fall through if COM activation is unavailable.
}
if ([EudicWindow]::Raise($window)) { exit 2 }
exit 3
