---
name: request-history
description: Separate shutdown intent from the observed outcome.
---

# request-history

User32 1074 in System records a process initiating a shutdown or restart.
Read the requested action and reason locally. A request can still be
interrupted. Look for a subsequent Kernel-General 13 and the next start
boundary. A sequence consistent with an orderly transition is stronger
evidence than a request alone.

If the same interval also has Kernel-Power 41 or EventLog 6008, retain
both facts in the handoff. Check that the request and the later report
belong to the same transition. Avoid classifying the outcome from intent.

Example handoff

> A restart was requested. Completion remains unconfirmed. Check for
> intervening startup records and the shutdown sequence.

The absence of a request in a partial export proves little. Keep the
requesting account, computer name and executable path on the machine.

Source
- https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-unexpected-reboots-system-event-logs
