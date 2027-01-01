# WordPress Production Hardening, PHP-FPM Pools, Redis Object Cache & WP-CLI Ops Pack

Original Apache-2.0 engineering runbook covering WordPress wp-config lockdown, Nginx FastCGI microcaching, Redis object caching, and WP-CLI automated maintenance.

## Included Skills
- `wp-config-and-filesystem-lockdown` - wp-config.php Lockdown, DISALLOW_FILE_EDIT & XML-RPC
- `fastcgi-cache-and-redis-object-cache` - Nginx FastCGI Page Cache & Redis Object Cache
- `wp-cli-backups-and-plugin-pinning` - WP-CLI Atomic Backups & Composer Bedrock Pinning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 32484f3f4210d1702fea2370e310ed493770ef91a78e54495a3ca492243da39f`)
- Verified `stateRoot`: `sha256-98b3a0ba3fd28394e4a2cf0e21eb9c57f1d4c1756e08aa6f8ac35fd8df6f389e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wordpress-production-php-fpm-redis-hardening-pack/build.mjs
node examples/wordpress-production-php-fpm-redis-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
