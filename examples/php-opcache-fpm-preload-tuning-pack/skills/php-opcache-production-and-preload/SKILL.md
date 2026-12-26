---
name: php-opcache-production-and-preload
description: Eliminate PHP script recompilation and OPcache restarts by sizing memory_consumption, interned_strings_buffer, and disabling timestamp checks in immutable deploys.
---
# PHP OPcache & Preloading Production Standards

## Bytecode Cache Hygiene
- Configure `opcache.enable=1`, `opcache.validate_timestamps=0` (with atomic symlink release + `USR2` PHP-FPM reload), and size `opcache.memory_consumption` (e.g. `256M`), `opcache.interned_strings_buffer` (`32M`), and `opcache.max_accelerated_files` above your actual PHP file count.
- Monitor `opcache_get_status()` for `oom_restarts` and `hash_restarts`—any value `> 0` indicates undersized OPcache causing full cache flushes and latency spikes.
- When using `opcache.preload`, preload only stable hot framework/vendor classes and remember preloaded files require a full PHP-FPM reload on deploy.
