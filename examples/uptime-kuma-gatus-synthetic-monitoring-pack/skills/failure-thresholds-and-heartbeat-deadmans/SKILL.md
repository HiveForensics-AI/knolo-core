---
name: failure-thresholds-and-heartbeat-deadmans
description: Use multi-probe failure thresholds to stop flaky alerts and monitor backup CronJobs with push heartbeats.
---
# Anti-Flap Failure Thresholds & Dead-Man's-Switch Heartbeats

## Operational Guidance
- Set failure-threshold >= 2-3 consecutive checks (e.g. 30-60s interval) with success-threshold >= 2 before firing or resolving PagerDuty/Slack alerts so single transient BGP blips do not wake on-call engineers.
- Pair pull probes with push/heartbeat monitors (Uptime Kuma Push or Gatus external endpoints) triggered by nightly backup, certificate-renewal, and ETL CronJobs so silent scheduler failures alert automatically.
