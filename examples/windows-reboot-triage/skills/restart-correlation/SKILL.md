---
name: restart-correlation
description: Correlate an unclean restart across two System providers.
---

# restart-correlation

The incident count comes from the restart boundaries. On one machine, anchor
a startup with Microsoft-Windows-Kernel-General 12, then inspect the records
associated with that startup. Kernel-Power 41 is written at the next boot
when the previous shutdown was incomplete. EventLog 6008 describes the
previous unexpected shutdown. These can be two observations of one event.
Logging time and the previous shutdown time in the message serve different
purposes. Retain both locally, with time zones.

Example for one confirmed interval with 41 and 6008, BugcheckCode 0

> One unclean restart is supported. The cause remains open. Check for a
> matching System error report and whether the event history is complete.

A zero can mean Windows could not record the code. Avoid blaming the power
supply. If another startup intervenes, split the intervals. With uncertain
boundaries, leave the count open. A single receipt can cover the guidance
for both observations.

Sources
- https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/event-id-41-restart
- https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-unexpected-reboots-system-event-logs
