---
name: windows-schtasks-encoding
description: A .cmd written for a scheduled task must be ASCII or match the OEM code page, or non-ASCII paths break at run time.
---

# windows-schtasks-encoding

`cmd.exe` reads a `.cmd` file with the OEM code page (`437` on US
English, `936` on Chinese). A batch file saved as UTF-8 with a BOM
breaks: the BOM bytes are executed as a command, and a path containing
Chinese characters in the action line is misread unless the file
encoding matches the code page.

## Rule

Save `.cmd` and `.bat` files for scheduled tasks as either:

- plain ASCII (no non-ASCII characters anywhere, including rem lines
  and echo text), or
- ANSI with the target machine's OEM code page.

PowerShell script files (.ps1) are read as UTF-8 with BOM or ANSI, so a
UTF-8 BOM is correct there but wrong in a `.cmd`.

An ASCII-only action avoids the problem entirely:

```bat
@echo off
schtasks /create /tn NightlyBackup /tr C:\jobs\backup.cmd /sc daily /st 02:00
```

`backup.cmd` references paths with the short (8.3) name or a mapped
drive when a non-ASCII path cannot be avoided:

```bat
dir /x C:\
```

## Failure signature

`schtasks /create /tr C:\计划任务\run.cmd` succeeds at creation but
`schtasks /run` ends with `0x80070002`, and Task Scheduler shows the
action with replacement characters where Chinese characters should be.
Confirm by exporting the XML:

```bat
schtasks /query /tn MyTask /xml | findstr /i "Command"
```

The `<Command>` element holds the wrong bytes.
