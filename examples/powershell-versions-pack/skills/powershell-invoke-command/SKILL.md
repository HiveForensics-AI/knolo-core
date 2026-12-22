---
name: powershell-invoke-command
description: Enable-PSRemoting registers endpoints only for the edition that ran it, and the default Microsoft.PowerShell configuration lands a remote script block in Windows PowerShell 5.1 even from a PowerShell 7 client, so pass -ConfigurationName explicitly.
---

# powershell-invoke-command

A WinRM connection runs the script block on the target inside a session
configuration, an endpoint bound to one engine. The default endpoint,
`Microsoft.PowerShell`, is the Windows PowerShell 5.1 engine. PowerShell
7 registers its own endpoints when `Enable-PSRemoting` runs inside 7: a
simple name (`PowerShell.7`) and a versioned name (`PowerShell.7.4.1`).
The cmdlet acts only for the edition that ran it and says so in its
warning; it never creates or repairs the 5.1 endpoint.

Which engine runs remotely is decided by `-ConfigurationName`, not by
the client version. A `pwsh` client that omits it connects to
`Microsoft.PowerShell`, and the script block executes under 5.1 on the
target, with every 5.1 behavior in this pack.

## Rule

Decide which engine the remote code needs, then name it:

```powershell
# Needs Windows PowerShell 5.1 on the target (the default).
Invoke-Command -ComputerName app01 -ConfigurationName Microsoft.PowerShell `
  -ScriptBlock { $PSVersionTable.PSVersion }

# Needs PowerShell 7 on the target: run Enable-PSRemoting inside pwsh
# on the target first.
Invoke-Command -ComputerName app01 -ConfigurationName PowerShell.7 `
  -ScriptBlock { $PSVersionTable.PSVersion }
```

Prepare a target once per edition, as administrator:

```bat
powershell.exe -NoProfile "Enable-PSRemoting -Force"
pwsh -NoProfile "Enable-PSRemoting -Force"
```

Then discover what a target offers before trusting it:

```powershell
Invoke-Command -ComputerName app01 `
  -ScriptBlock { Get-PSSessionConfiguration | Select-Object Name, PSVersion }
```

Pin the versioned configuration name (`PowerShell.7.4.1`) when the
remote code depends on a specific 7.x feature; `PowerShell.7` follows
the installed 7.x.

## Failure signature

`Connecting to remote server app01 failed with the following error
message : The WS-Management service cannot process the request. The
resource URI (http://schemas.microsoft.com/powershell/Microsoft.PowerShell)
was not found in the WS-Management catalog.` The target has no 5.1
endpoint: it only ever had `Enable-PSRemoting` run from 7 on a minimal
image, or someone ran `Unregister-PSSessionConfiguration`. Run
`Enable-PSRemoting` once in `powershell.exe` on the target, or connect
with `-ConfigurationName PowerShell.7`.

A remote script block fails on an empty `$IsWindows`, on UTF-8 output,
or on a 7-only parameter although the client runs `pwsh`. The client
did not pass `-ConfigurationName`, so the block ran under the target's
5.1 endpoint. Confirm with
`Invoke-Command app01 { $PSVersionTable.PSEdition }`, enable the 7
endpoint on the target, then add `-ConfigurationName PowerShell.7`.

`Enable-PSRemoting` on a client machine stops with `WinRM firewall
exception will not work since one of the network connection types on
this machine is set to Public`. Change the profile to Private
(`Set-NetConnectionProfile -InterfaceIndex <idx> -NetworkCategory
Private`) and rerun. That is a firewall precondition, not an execution
policy or an edition problem.
