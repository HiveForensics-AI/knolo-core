---
name: php-atomic-deploys-and-realpath-cache
description: Deploy PHP updates with zero 502 errors by combining atomic release symlinks, NGINX $realpath_root, and graceful PHP-FPM USR2 reloads.
---
# Zero-Downtime Atomic PHP Deploys

## Release Safety
- Pass `SCRIPT_FILENAME $realpath_root$fastcgi_script_name` from NGINX to PHP-FPM when using atomic symlink swaps so OPcache keys files by immutable release path rather than stale symlink targets.
- Tune `realpath_cache_size = 4096k` and `realpath_cache_ttl = 600` to slash `lstat` syscall overhead on Composer autoloader trees.
- Configure `process_control_timeout = 10s` in `php-fpm.conf` so graceful `SIGUSR2` reloads allow active requests to finish before workers restart.
