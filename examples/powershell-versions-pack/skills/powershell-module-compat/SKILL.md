---
name: powershell-module-compat
description: Windows PowerShell-only modules (CompatiblePSEditions Desktop, such as WebAdministration or ActiveDirectory) load in PowerShell 7 only through Import-Module -UseWindowsPowerShell, which proxies them over a background 5.1 session with serialization and runspace limits.
---

# powershell-module-compat

PowerShell 7 on Windows adds `C:\Program Files\WindowsPowerShell\Modules`
and `C:\Windows\System32\WindowsPowerShell\v1.0\Modules` to
`$env:PSModulePath`, so `Get-Module -ListAvailable` finds the 5.1
modules. Finding them is not loading them. A module whose manifest
declares `CompatiblePSEditions = @('Desktop')` targets the .NET
Framework and Windows PowerShell: IIS `WebAdministration`, RSAT
`ActiveDirectory`, older `SqlServer`, snap-in era and third-party
modules. Many in-box modules on recent Windows declare
`Desktop, Core` and import natively; check before deciding:

```powershell
(Get-Module -ListAvailable WebAdministration).CompatiblePSEditions
```

## Rule

Import a Desktop-only module in 7 through the Windows PowerShell
Compatibility layer, explicitly, so the result does not depend on where
the module was found:

```powershell
Import-Module WebAdministration -UseWindowsPowerShell
Import-Module ActiveDirectory -UseWindowsPowerShell
```

The first such import starts a background Windows PowerShell 5.1
process and opens a `WinPSCompatSession`, listed by `Get-PSSession`. The
exported cmdlets come back as proxy functions in a generated module under
`$Env:TEMP\remoteIpMoProxy_<Module>_<Version>_localhost_<Guid>`; the
folder goes away when the session closes.

Know what the layer costs before depending on it:

- It works only on Windows, with Windows PowerShell 5.1 installed.
- Arguments and results are serialized across the session like any
  remoting call: live objects, script blocks passed as arguments, and
  types defined by the module are not available on the 7 side.
- Every proxied module shares the one `WinPSCompatSession` runspace;
  cmdlets from different modules see the same 5.1 state and run one at
  a time.
- `PSScheduledJob`, `BestPractices`, and `UpdateServices` are on the
  default deny list (`WindowsPowerShellCompatibilityModuleDenyList` in
  `$PSHOME\powershell.config.json`) and refuse the switch.

When the whole step needs such a module, run that step in 5.1 instead of
mixing engines:

```bat
powershell.exe -NoProfile -Command "Import-Module WebAdministration; Start-WebAppPool 'DefaultAppPool'"
```

`Import-Module -SkipEditionCheck` (7 only) forces a Desktop module into
7 without the proxy; it only delays the failure to the first .NET
Framework call. Prefer the explicit `powershell.exe` step or
`-UseWindowsPowerShell`.

## Failure signature

`Import-Module WebAdministration` in 7 fails with a .NET assembly load
error (a type or assembly such as `System.Web` or
`Microsoft.Web.Administration` cannot be loaded), or the module imports
but every cmdlet fails on a missing type. Check the manifest:

```powershell
Get-Module -ListAvailable WebAdministration |
  Select-Object Name, Version, CompatiblePSEditions
```

`Desktop` only means the module needs 5.1. Repeat the import with
`-UseWindowsPowerShell`; `Get-PSSession` then lists `WinPSCompatSession`
and `Get-Command -Module WebAdministration` shows the cmdlets as
proxy functions.

A proxied cmdlet returns an object whose methods or some properties are
missing, or fails when a script block is passed as an argument. That is
the serialization boundary, not a module bug: keep logic that needs live
objects inside the 5.1 step, or use the cmdlet surface that returns
deserialized data by design.
