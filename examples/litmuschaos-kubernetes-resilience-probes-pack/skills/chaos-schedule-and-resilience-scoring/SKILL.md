---
name: chaos-schedule-and-resilience-scoring
description: Automate recurring LitmusChaos ChaosSchedules in staging and track per-service resilience scores over releases.
---
# Automated Staging Game-Days & Resilience Score Regression

## Operational Guidance
- Schedule non-overlapping ChaosSchedule windows in staging covering pod kill, DNS latency, and disk fill so regressions in retry backoff or circuit breakers surface before production releases.
- Export ChaosResult verdicts (Pass/Fail + probeSuccessPercentage) to Prometheus via chaos-exporter and block promotion when a critical tier-1 service drops below its baseline resilience threshold.
