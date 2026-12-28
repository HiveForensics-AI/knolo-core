---
name: dead-mans-switch-heartbeats
description: Detect silent Alertmanager, backup cron, or ETL failures using Opsgenie dead-man's-switch Heartbeats.
---
# Heartbeat Watchdogs for Cron Jobs & Monitoring Pipeline Health

## Catching Silent Failures
- Configure an Opsgenie Heartbeat pinged every 5 minutes by a constant `Watchdog` alert in Prometheus/Alertmanager so you get paged immediately if the monitoring stack itself dies.
- Ping a dedicated Heartbeat at the end of nightly database backup and billing reconciliation jobs only after exit status 0 and checksum verification succeed.
