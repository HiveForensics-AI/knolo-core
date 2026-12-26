---
name: journald-storage-caps-and-rate-limits
description: Stop systemd-journald from filling root disks or silently dropping incident logs by tuning SystemMaxUse, MaxFileSec, and per-service RateLimitBurst.
---
# systemd-journald Disk Caps & Rate Limits

## Journal Governance
- Configure `/etc/systemd/journald.conf.d/99-caps.conf` with explicit `Storage=persistent`, `SystemMaxUse=2G`, `SystemKeepFree=5G`, `MaxRetentionSec=14day`, and `Compress=yes` so `journald` never fills `/var` during an error storm.
- Watch for default `RateLimitIntervalSec=30s` / `RateLimitBurst=10000` silently dropping critical crash stack traces from high-QPS services; raise `LogRateLimitBurst=` per high-volume systemd unit rather than disabling rate limits globally.
- Validate disk usage with `journalctl --disk-usage` and reclaim emergency space safely via `journalctl --vacuum-size=500M`.
