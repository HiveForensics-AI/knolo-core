---
name: imjournal-rate-limits-and-impstats
description: Prevent journald storms from starving rsyslog and track queue depth continuously.
---
# imjournal Rate Limiting & impstats Health Telemetry

## Operational Guidance
- Tune imjournal ratelimit.interval/burst and persist StateFile=/var/lib/rsyslog/imjournal.state so restarts resume cleanly without re-reading the full journal.
- Enable impstats with JSON formatting to track queue size, discarded messages, and omrelp failure counters.
