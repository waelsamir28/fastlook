# Persistent helper: reads one command per line from stdin, answers on stdout.
# Commands:
#   PING       -> PONG
#   SELECTION  -> <absolute path of the selected file in the foreground Explorer
#                 window> | MULTI:<count> | (empty line when not applicable)
# Used by electron/space-hook.cjs for the global Space-bar quick preview.
$ErrorActionPreference = "SilentlyContinue"

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class FastlockWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@

$shell = New-Object -ComObject Shell.Application

function Get-ForegroundInfo {
  $hwnd = [FastlockWin32]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 256
  [FastlockWin32]::GetClassName($hwnd, $sb, 256) | Out-Null
  $procId = 0
  [FastlockWin32]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null
  $procName = ""
  try { $procName = (Get-Process -Id $procId -ProcessName) } catch { }
  return @{ Hwnd = $hwnd.ToInt64(); Class = $sb.ToString(); Proc = $procName }
}

function Get-SelectedPath($targetHwnd) {
  foreach ($w in $shell.Windows()) {
    if ($null -eq $w) { continue }
    try {
      if ([int64]$w.HWND -eq $targetHwnd) {
        $items = $w.Document.SelectedItems()
        if ($items.Count -eq 1) { return $items.Item(0).Path }
        if ($items.Count -gt 1) { return "MULTI:$($items.Count)" }
        return ""
      }
    } catch { }
  }
  return ""
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq "PING") { [Console]::Out.WriteLine("PONG"); [Console]::Out.Flush(); continue }
  if ($line -eq "SELECTION") {
    $result = ""
    try {
      $fg = Get-ForegroundInfo
      # Only Explorer windows (and the desktop) can provide a selection.
      if ($fg.Proc -eq "explorer") {
        $result = Get-SelectedPath $fg.Hwnd
        if (-not $result -and ($fg.Class -eq "Progman" -or $fg.Class -eq "WorkerW")) {
          foreach ($w in $shell.Windows()) {
            if ($null -eq $w) { continue }
            try {
              if ($w.Name -eq "Program Manager") {
                $items = $w.Document.SelectedItems()
                if ($items.Count -eq 1) { $result = $items.Item(0).Path }
                elseif ($items.Count -gt 1) { $result = "MULTI:$($items.Count)" }
                break
              }
            } catch { }
          }
        }
      }
    } catch { }
    [Console]::Out.WriteLine($result)
    [Console]::Out.Flush()
  }
}
