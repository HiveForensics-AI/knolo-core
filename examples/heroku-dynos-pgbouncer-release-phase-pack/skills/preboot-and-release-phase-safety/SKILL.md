---
name: preboot-and-release-phase-safety
description: Eliminate deploy downtime and migration races using Heroku Preboot, release-phase scripts, and 30s SIGTERM handling.
---
# Heroku Preboot Cutovers, Release Phase & SIGTERM Drain

## Safe Dyno Rollouts
- Run idempotent backwards-compatible migrations in the `Procfile` `release:` phase on `heroku` so failed schema changes abort the release before new web dynos receive traffic.
- Enable Heroku Preboot with at least 2 web dynos and trap `SIGTERM` to finish in-flight HTTP requests within the 30-second grace period before `SIGKILL`.
