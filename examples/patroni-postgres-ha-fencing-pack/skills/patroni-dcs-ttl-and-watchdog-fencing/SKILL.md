---
name: patroni-dcs-ttl-and-watchdog-fencing
description: Prevent dual-primary PostgreSQL corruption in Patroni by enabling Linux softdog/hardware watchdogs and tuning ttl, loop_wait, and retry_timeout.
---
# Patroni DCS Leases & Watchdog Split-Brain Fencing

## Fencing Invariants
- Enable `watchdog.mode: required` (backed by hardware `/dev/watchdog` or `softdog` with `safety_margin: 5`) in `patroni` so a partitioned primary panics and drops traffic strictly before its DCS leader key expires.
- Maintain the timing invariant `ttl >= 3 * loop_wait` and `retry_timeout <= ttl / 2` (e.g. `ttl: 30`, `loop_wait: 10`, `retry_timeout: 10`) to avoid false failovers during transient DCS latency spikes.
- Keep `pg_rewind` enabled with `wal_log_hints = on` (or data checksums) so a former primary rejoins automatically without full basebackup cloning.
