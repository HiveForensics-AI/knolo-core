---
name: php-fpm-pm-sizing-and-slowlog
description: Prevent PHP-FPM container OOMKills and queue backlogs by calculating pm.max_children from resident worker RSS and enabling slowlog/status metrics.
---
# PHP-FPM Process Manager Sizing

## Worker Pool Tuning
- Calculate `pm.max_children = floor((Container_RAM - OS_and_OPcache_Overhead) / Avg_FPM_Worker_RSS)` using real measured RSS under production traffic rather than guessing.
- Prefer `pm = static` for dedicated predictable high-traffic pods (zero fork latency) or `pm = dynamic` with tuned `pm.start_servers`/`pm.min_spare_servers`, paired with `pm.max_requests = 500–2000` to recycle gradual extension memory leaks.
- Enable `request_slowlog_timeout = 3s`, `request_terminate_timeout` (aligned with NGINX `fastcgi_read_timeout`), and expose `/fpm-status` internally to alert on `listen queue > 0`.
