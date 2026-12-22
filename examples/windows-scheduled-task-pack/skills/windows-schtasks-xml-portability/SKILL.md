---
name: windows-schtasks-xml-portability
description: Exported scheduled-task XML carries machine-specific principals. Adjust them before importing on another machine.
---

# windows-schtasks-xml-portability

`schtasks /query /tn MyTask /xml` exports the task definition with its
`<Principal>`, including the account SID and logon type of the machine it
came from. Importing that XML on another machine fails or silently binds
to a missing account.

## Rule

Before import, replace the principal with a portable one:

```xml
<Principal id="Author">
  <UserId>S-1-5-18</UserId>
  <RunLevel>HighestAvailable</RunLevel>
</Principal>
```

`S-1-5-18` is the local SYSTEM account on every Windows machine, so a
SYSTEM task imports unchanged. A user-scoped task must be re-bound:

```xml
<Principal id="Author">
  <UserId>DOMAIN\imported-user</UserId>
  <LogonType>Password</LogonType>
</Principal>
```

Then import:

```bat
schtasks /create /tn MyTask /xml task.xml /f
```

## Failure signature

`schtasks /create /xml task.xml` reports `ERROR: No mapping between
account names and security IDs was done`, or the task registers but
`schtasks /run` fails with `0x80071392` because the principal SID does
not exist on this machine. Confirm by grepping the XML for the source
machine SID:

```bat
findstr /i "UserId" task.xml
```
