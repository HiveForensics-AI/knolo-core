---
name: alertmanager-watchdog-and-for-clauses
description: Detect silent alerting pipeline outages with an always-firing Watchdog alert and prevent flapping pages with Prometheus for: durations.
---
# Watchdog Heartbeats & Flap Prevention

## Pipeline Verification
- Maintain an always-firing `Watchdog` alert (`expr: vector(1)`) routed to an external dead-man's-switch (Healthchecks.io / PagerDuty Heartbeat / Cronitor) with `repeat_interval: 5m` so a dead Prometheus or Alertmanager cluster triggers an out-of-band page.
- Pair every Prometheus alert rule with a sensible `for:` duration (`for: 5m` for SLO burns, `for: 10m` for disk/memory) and `keep_firing_for:` where appropriate so transient 30-second spikes never wake on-call.
- Test custom Go notification templates (`*.tmpl`) against empty/missing annotations so a nil field never breaks alert delivery.
