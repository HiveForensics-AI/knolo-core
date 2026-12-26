# PHP-FPM Process Manager Sizing, OPcache Interned Strings & Preload Zero-Downtime Reloads Knowledge Pack

High-performance PHP operations handbook for PHP-FPM max_children math, OPcache immutable bytecode caching, preloading safety, and zero-downtime atomic deploys.

## Included Skills
- `php-opcache-production-and-preload` - OPcache Memory Sizing, validate_timestamps=0 & Interned Strings Headroom
- `php-fpm-pm-sizing-and-slowlog` - PHP-FPM pm.max_children Memory Math, max_requests & Slowlog Diagnostics
- `php-atomic-deploys-and-realpath-cache` - Atomic Symlink Releases, realpath_cache_size & Graceful FPM Reloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 45de748ac2c780f003d84beb165eb2fbd0ff6cc9b0c95f5c8c2440baf52d59e9`)
- Verified `stateRoot`: `sha256-7bdedba775d3697317b53ef6a59cd780622bb8870f1280874697ba76f3e857b4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/php-opcache-fpm-preload-tuning-pack/build.mjs
node examples/php-opcache-fpm-preload-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
