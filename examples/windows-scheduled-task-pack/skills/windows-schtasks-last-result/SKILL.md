---
name: windows-schtasks-last-result
description: Read Last Result and the Task Scheduler operational log to diagnose a scheduled task instead of guessing.
---

# windows-schtasks-last-result

`schtasks /query` prints the exit code the action itself returned. The
Task Scheduler operational log records why the task did or did not start.
Both are read-only and answer more than a rerun.

## Rule

Read the result code first:

```bat
schtasks /query /tn MyTask /fo LIST /v | findstr /i "Last Result"
```

Common codes and their source:

| Code         | Meaning                              | Where to look         |
| ------------ | ------------------------------------ | --------------------- |
| `0x0`        | Success                              | —                     |
| `0x1`        | The action exited 1                  | Action output         |
| `0x41303`    | Task has not yet run                 | Trigger               |
| `0x41306`    | Task terminated by user or timeout   | Settings tab          |
| `0x800710e0` | Operator or administrator refused    | Logon mode, run level |
| `0x80070002` | File not found                       | Action path, quoting  |

For start failures that never produce a result code, read the operational
log:

```bat
wevtutil qe Microsoft-Windows-TaskScheduler/Operational /c:20 /rd:true /f:text /q:"*[System[(EventID=101 or EventID=203)]]"
```

Event 101 is a launch failure with the error code; event 203 is a failed
action completion.

## Failure signature

The task shows `Last Run Time` in the past but `Last Result` is empty or
`0x41303`, and the worker log has no new lines. The trigger did not fire.
Check the trigger tab and the computer timezone before rerunning the
action manually.
