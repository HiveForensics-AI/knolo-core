---
name: redis-file-locking-and-system-cron-jobs
description: Configure Redis memcache.locking and real system cron (never AJAX cron) for reliable Nextcloud concurrency.
---
# Redis Transactional File Locking & System Cron Execution

## Operational Guidance
- Configure memcache.local (APCu) plus memcache.distributed and memcache.locking backed by Redis so concurrent WebDAV/desktop-client syncs do not thrash PostgreSQL oc_file_locks rows.
- Switch background jobs from AJAX to system cron running php -f /var/www/html/cron.php every 5 minutes (or a dedicated cron sidecar in Kubernetes) and alert if lastcron drifts past 15 minutes.
