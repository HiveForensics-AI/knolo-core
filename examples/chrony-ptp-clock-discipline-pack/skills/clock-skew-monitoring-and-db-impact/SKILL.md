---
name: clock-skew-monitoring-and-db-impact
description: Prevent CockroachDB, Spanner-style, and TLS failures by alerting on Chrony root dispersion, stratum loss, and offset thresholds.
---
# Clock Skew Observability & Database Guardrails

## Alerting & Recovery
- Scrape `chronyc tracking` / `node_timex_offset_seconds` and alert when absolute offset exceeds `50ms` (or `10ms` for CockroachDB/HLC clusters), `root dispersion` spikes, or `node_timex_sync_status == 0`.
- Remember that monotonic timers (`CLOCK_MONOTONIC`)—not wall clocks (`CLOCK_REALTIME`)—must be used inside application code for measuring timeouts, retries, and lease durations.
- Verify `timedatectl` shows `RTC in local TZ: no` (UTC everywhere) across every Linux host.
