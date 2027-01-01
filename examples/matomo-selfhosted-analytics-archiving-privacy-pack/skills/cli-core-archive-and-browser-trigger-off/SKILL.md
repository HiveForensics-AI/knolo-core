---
name: cli-core-archive-and-browser-trigger-off
description: Prevent Matomo UI page loads from timing out or overloading PHP-FPM on busy sites.
---
# Disable Browser Archiving & Run CLI core:archive

## Operational Guidance
- Disable browser-triggered archiving in Matomo General Settings (enable_browser_archiving_triggering = 0) and run ./console core:archive via systemd timer/cron every 15-60 minutes.
- Set --concurrent-requests-per-website and --concurrent-archivers conservatively so archive workers never saturate MariaDB CPU or connection pools.
