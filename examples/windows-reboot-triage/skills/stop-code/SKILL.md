---
name: stop-code
description: Interpret a decimal BugcheckCode and seek corroboration.
---

# stop-code

For Microsoft-Windows-Kernel-Power 41 in System, preserve the original
BugcheckCode and its base. A positive decimal 159 gives hexadecimal
0x0000009F. The padded form lets a reviewer compare it with the code in a
System report from Microsoft-Windows-WER-SystemErrorReporting 1001. Check
that the report refers to the same restart. Other providers reuse the ID.

With a matching report, record the reported bugcheck once. With only a
nonzero number, record a lead and ask for the matching report. A missing
value, a zero and an invalid string have different meanings. Keep them
distinct. If reports conflict, revisit the grouping before naming a code.
A code alone cannot identify a faulty component.

Example handoff

> A stop error is plausible. The recorded decimal value 159 converts to
> 0x0000009F. Compare the System error report for this restart locally.

Keep crash dumps, account names and paths out of shared artifacts.

Sources
- https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/event-id-41-restart
- https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-unexpected-reboots-system-event-logs
