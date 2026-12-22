---
name: windows-schtasks-runlevel-logon
description: Run level, stored credentials, and interactive-only flags decide whether a scheduled task runs unattended.
---

# windows-schtasks-runlevel-logon

A task that runs while the author is testing can still be configured to
run only when that user is logged on, or to demand a stored password that
was never saved. Three flags decide the unattended behavior.

## Rule

- `/rl HIGHEST` runs the action elevated. `/rl LIMITED` (default) does
  not. A task that writes to `HKLM` or `C:\Program Files` fails with
  access denied at `LIMITED`.
- `/ru SYSTEM` needs no password and runs unattended, but has no user
  profile or network share credentials.
- `/ru DOMAIN\user` without `/np` prompts for the password at creation
  and stores it. With `/np` (no password), the task runs only when that
  user is logged on.
- `/it` (interactive only) means the task is skipped when the user is
  not logged on, even if the trigger fires.

An unattended nightly task that must run elevated and without a logged-on
user is registered with:

```bat
schtasks /create /tn NightlyElevated /tr C:\jobs\run.cmd /sc daily /st 02:00 /ru SYSTEM /rl HIGHEST
```

## Failure signature

`schtasks /query /tn MyTask /v` shows `Logon Mode: Interactive only`
or `Run As User: <user> (No stored password)` while `Last Run Time`
stays empty. The trigger fires but the task never starts, and Task
Scheduler history records event 101 with error `2147943785`
(`0x800710e0`: the operator or administrator has refused the request).
