---
name: h12-request-timeout-and-r14-memory
description: Offload long jobs from web dynos to prevent H12 router drops and size worker concurrency to avoid R14 swap thrashing.
---
# Eliminating H12 30s Router Timeouts & R14 Memory Quota Swapping

## Dyno Resource Stability
- Move report exports, webhook fan-out, and AI calls onto background worker dynos so web requests never breach the hard 30-second Heroku Router `H12` timeout (which leaves the app thread still running after the client disconnects).
- Size `WEB_CONCURRENCY` conservatively against dyno RAM (e.g. `NODE_OPTIONS=--max-old-space-size=...` or Puma worker counts) and alert on any `R14 Memory quota exceeded` log event before swap latency cascades.
