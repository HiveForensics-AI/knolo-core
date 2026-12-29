---
name: powershell-execution-policy
description: Execution policy is a per-edition Windows setting with MachinePolicy and UserPolicy above Process, CurrentUser, and LocalMachine; automation passes -ExecutionPolicy Bypass on the launcher and unblocks downloaded files instead of changing the machine.
---

# powershell-execution-policy

Execution policy decides whether a `.ps1` file may run. Both engines
enforce it on Windows, and it is not a security boundary. The effective
value is the first scope that is not `Undefined`, in this order:

```text
MachinePolicy (Group Policy, machine) > UserPolicy (Group Policy, user)
  > Process > CurrentUser > LocalMachine
```

`Get-ExecutionPolicy -List` prints every scope, and `Get-ExecutionPolicy`
prints the effective one. Values: `Restricted` (no script files),
`AllSigned`, `RemoteSigned`, `Unrestricted`, `Bypass`, `Undefined`.

Windows PowerShell 5.1 and PowerShell 7 keep separate `CurrentUser` and
`LocalMachine` settings. 5.1 stores them under
`Software\Microsoft\PowerShell\1\ShellIds`; 7 keeps its own values under
`Software\Microsoft\PowerShellCore\ShellIds` and reads a system-wide
`"Microsoft.PowerShell:ExecutionPolicy"` entry from
`$PSHOME\powershell.config.json`, which the 7 installer sets to
`RemoteSigned`. On one machine `Get-ExecutionPolicy -List` reported
`LocalMachine=Undefined` in 5.1 and `LocalMachine=RemoteSigned` in 7.
Group Policy scopes apply to both engines.

## Rule

For automation, change the process, not the machine. The switch lasts
for that process and writes nothing to the registry:

```bat
powershell.exe -NoProfile -ExecutionPolicy Bypass -File build.ps1
pwsh -NoProfile -ExecutionPolicy Bypass -File build.ps1
```

Process scope is the `PSExecutionPolicyPreference` environment variable,
so a child `powershell.exe` started from that session inherits it; a
scheduled task, a service, or a new terminal does not. Put the switch on
the outermost launcher.

Under `RemoteSigned`, remove the mark of the web from downloaded files
instead of loosening the policy:

```powershell
Unblock-File -Path .\tool.ps1
Get-ChildItem .\tools -Recurse -Filter *.ps1 | Unblock-File
```

Only for a person running local scripts interactively, set the narrowest
scope that works, `CurrentUser`, in the engine they use:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Check the result in the engine the launcher actually runs:

```bat
powershell -NoProfile -Command "Get-ExecutionPolicy -List"
pwsh -NoProfile -Command "Get-ExecutionPolicy -List"
```

## Failure signature

`File C:\work\build.ps1 cannot be loaded because running scripts is
disabled on this system.` The effective policy is `Restricted`: the 5.1
default on Windows client, and the effective value in a 7 install whose
`powershell.config.json` does not set `RemoteSigned`.
`Get-ExecutionPolicy -List` names the scope that defines it;
`-ExecutionPolicy Bypass` on the launcher overrides `CurrentUser` and
`LocalMachine` only.

`File C:\work\tool.ps1 cannot be loaded. The file C:\work\tool.ps1 is
not digitally signed. You cannot run this script on the current system.`
The file came from the internet or a share and carries a mark of the
web; `Unblock-File` removes it, and `-ExecutionPolicy Bypass` on the
launcher sidesteps it.

The same "running scripts is disabled" error appears with
`-ExecutionPolicy Bypass` on the command line, and
`Get-ExecutionPolicy -List` shows `MachinePolicy=Restricted` or
`AllSigned`. Group Policy wins over every scope including `Process`; the
fix is that policy. Execution policy only governs script files, so
`-Command` with inline code still runs under it.
