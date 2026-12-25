---
name: systemd-watchdog-restart-limits
description: Configuring Restart=on-failure, RestartSec backoff, WatchdogSec liveness, and bounded journald disk usage.
---

# systemd WatchdogSec, StartLimitBurst & Journald Rate Limits

## Crash-Loop & Logging Hygiene
- Pair Restart=on-failure with RestartSec=2s, StartLimitIntervalSec=60s, and StartLimitBurst=5 so a broken config fails visibly instead of hot-looping CPU and flooding journald.
- Bound SystemMaxUse and RuntimeMaxUse in journald.conf and enable WatchdogSec= with sd_notify(WATCHDOG=1) for deadlock-prone daemons.
