---
name: exiqgrep-and-retry-queue-hygiene
description: Audit deferred and frozen queues rapidly and keep spool/hints databases healthy.
---
# exiqgrep Queue Diagnostics & Frozen-Message Cleanup

## Operational Guidance
- Use exim -bp, exiqsumm, and exiqgrep -z / -f to pinpoint failing recipient domains or stuck bounce storms and inspect delivery reasons with exim -Mvl <msgid>.
- Schedule periodic exim_tidydb maintenance on retry/wait-remote_smtp hints databases and monitor spool disk usage with alerts.
