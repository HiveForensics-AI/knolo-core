---
name: windows-schtasks-action-quoting
description: Windows scheduled tasks: quote the action so paths with spaces survive schtasks /create.
---

# windows-schtasks-action-quoting

`schtasks /create /tr` parses the action string twice: first by schtasks,
then by `cmd.exe`. A path with a space, such as
`C:\Program Files\MyTool\run.exe`, is split at the first space unless the
whole command is quoted, and the inner quotes must be escaped for schtasks
as well.

## Rule

Wrap the whole action in escaped quotes and quote the executable path
inside it:

```bat
schtasks /create /tn MyTask /tr "\"C:\Program Files\MyTool\run.exe\" --flag" /sc daily /st 03:00
```

For a PowerShell action, pass the script path the same way:

```bat
schtasks /create /tn MyTask /tr "powershell -NoProfile -ExecutionPolicy Bypass -File \"C:\scripts with space\run.ps1\"" /sc daily /st 03:00
```

## Failure signature

The task is created, but `schtasks /run /tn MyTask` ends with last result
`0x2` or `0x80070002` (file not found), and Task Scheduler shows the action
truncated at the first space in the **Actions** tab. Confirm with:

```bat
schtasks /query /tn MyTask /xml | findstr /i "Command"
```

The XML `<Command>` must contain the full path. If it stops at
`C:\Program`, the quoting was stripped, not the file.
