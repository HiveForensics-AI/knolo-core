---
name: powershell-version-detection
description: powershell.exe is Windows PowerShell 5.1 and pwsh.exe is PowerShell 7+, installed side by side; a script that must run under both detects the edition with $PSVersionTable.PSEdition and a launcher names the engine it needs.
---

# powershell-version-detection

Windows ships `powershell.exe` from
`C:\Windows\System32\WindowsPowerShell\v1.0`. It is Windows PowerShell
5.1, the last release of that line, and every Windows machine has it.
PowerShell 7 installs side by side as `pwsh.exe`
(`C:\Program Files\PowerShell\7`) and never replaces 5.1. After 7 is
installed, a launcher that says `powershell` still runs 5.1.

## Rule

Name the engine in the launcher instead of assuming it:

- `powershell.exe -NoProfile -File script.ps1` runs on every Windows
  machine, under 5.1.
- `pwsh -NoProfile -File script.ps1` runs under 7+; check
  `Get-Command pwsh -ErrorAction SilentlyContinue` before relying on it.

Inside a script, read the engine instead of guessing:

```powershell
$PSVersionTable.PSEdition   # Desktop = Windows PowerShell 5.1, Core = 7+
$PSVersionTable.PSVersion   # 5.1.x or 7.x.y
(Get-Process -Id $PID).Path # the engine running this script
```

Guard scripts that use 7-only syntax (`??`, `?.`, the ternary operator,
`ForEach-Object -Parallel`) with a `#Requires` line. 5.1 understands
both forms and refuses the file before running anything, with exit code
1:

```powershell
#Requires -PSEdition Core
#Requires -Version 7.0
```

The two editions load different profiles: 5.1 reads
`$HOME\Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1`,
7 reads `$HOME\Documents\PowerShell\Microsoft.PowerShell_profile.ps1`.
A function or module path defined in one is missing in the other, so
automation passes `-NoProfile` and sets up its own state.

## Failure signature

A scheduled task, `package.json` script, or `.cmd` file that calls
`powershell -File build.ps1` keeps running 5.1 after PowerShell 7 was
installed to fix it. The script fails on an empty `$IsWindows`, on
UTF-8 output, or on a 7-only parameter, while the same file works in an
interactive `pwsh` window. `#Requires -PSEdition Core` turns that into a
named error, `ScriptRequiresUnmatchedPSEdition`: "The script 'core.ps1'
cannot be run because it contained a "#requires" statement for
PowerShell editions 'Core'. The edition of PowerShell that is required
by the script does not match the currently running PowerShell Desktop
edition." (`#Requires -Version 7.0` gives
`ScriptRequiresUnmatchedPSVersion`.) Confirm which engine the launcher
gets:

```bat
powershell -NoProfile -Command "$PSVersionTable.PSEdition; (Get-Process -Id $PID).Path"
pwsh -NoProfile -Command "$PSVersionTable.PSEdition; (Get-Process -Id $PID).Path"
```

The first prints `Desktop` on every Windows machine. If the script needs
`Core`, change the launcher to `pwsh`, not the script.
