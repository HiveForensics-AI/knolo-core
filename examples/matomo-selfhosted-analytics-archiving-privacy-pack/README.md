# Matomo Self-Hosted Web Analytics, CLI Core:Archive Cron, MySQL Partitioning & GDPR Pack

Original Apache-2.0 engineering runbook covering Matomo browser-archiving disablement, console core:archive scheduling, IP anonymization, and high-traffic MariaDB tuning.

## Included Skills
- `cli-core-archive-and-browser-trigger-off` - Disable Browser Archiving & Run CLI core:archive
- `gdpr-anonymization-and-raw-log-pruning` - Privacy Anonymization & Scheduled Raw Log Deletion
- `queued-tracking-redis-and-geoip-updates` - QueuedTracking with Redis & GeoIP2 DB Automation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2fad4e01375afa2febf127403e8a71fe90febf47e736c2c27f9c28984f3cb74f`)
- Verified `stateRoot`: `sha256-fc6b818f17eef4ce10bfd4f500428d4d5fae3dc84994debacd17041579ca638a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/matomo-selfhosted-analytics-archiving-privacy-pack/build.mjs
node examples/matomo-selfhosted-analytics-archiving-privacy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
