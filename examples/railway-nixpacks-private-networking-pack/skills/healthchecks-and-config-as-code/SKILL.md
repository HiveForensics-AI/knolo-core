---
name: healthchecks-and-config-as-code
description: Pin build/deploy settings in railway.toml and drain in-flight HTTP traffic cleanly on SIGTERM.
---
# railway.toml Config-as-Code, Healthcheck Cutovers & Graceful SIGTERM

## Zero-Downtime Deploys
- Commit `railway.toml` / `railway.json` with an explicit `healthcheckPath` (checking app readiness without hard-failing on non-critical third-party APIs), `healthcheckTimeout`, and `restartPolicyType`.
- Handle `SIGTERM` by closing listening sockets, draining active HTTP requests and DB transactions, and exiting cleanly within the overlap window.
