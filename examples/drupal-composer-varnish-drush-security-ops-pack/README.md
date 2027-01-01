# Drupal 10/11 Composer Workflows, Config Sync (CMI), Varnish Cache Tags & Drush Ops Pack

Original Apache-2.0 engineering runbook covering Drupal CMI config management, Varnish cache-tag invalidation, trusted_host_patterns hardening, and Drush deploys.

## Included Skills
- `cmi-config-sync-and-composer-deploys` - Drupal CMI Config Sync & Zero-Drift Composer Deploys
- `varnish-cache-tags-and-redis-backends` - Varnish Purge Cache Tags & Redis Cache Bins
- `cron-queues-and-security-advisories` - Drush Cron Workers & Security Advisory Patching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ff70abc0e64a50e356e30425b6baed3474dcb186c0b121ec22208d4e6aca8ed1`)
- Verified `stateRoot`: `sha256-880d7e034ba9f4b7ccc0b79df66cf2cfcbbc4f76ff3259068a889d4ecf3cc2fb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/drupal-composer-varnish-drush-security-ops-pack/build.mjs
node examples/drupal-composer-varnish-drush-security-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
