---
name: cron-schedule-timezone-and-grace-calibration
description: Align Healthchecks cron schedules, DST-safe UTC timezones, and realistic grace periods to eliminate false alarms.
---
# UTC Schedule Alignment & Realistic Grace-Window Calibration

## Operational Guidance
- Configure both Kubernetes/systemd CronJobs and Healthchecks check schedules in UTC (avoiding ambiguous local DST spring-forward/fall-back transitions) and set Grace Time to at least 2x the job's p99 runtime.
- Manage checks declaratively via the Healthchecks Management API (or OpenTofu/Terraform healthchecksio provider) in Git so every new production CronJob ships with dead-man's-switch coverage automatically.
