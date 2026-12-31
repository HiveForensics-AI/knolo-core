# Nextcloud Enterprise Groupware, PostgreSQL/Redis Locking, S3 Primary Storage, Cron & Maintenance Upgrades Pack

Original Apache-2.0 engineering runbook covering Nextcloud Redis transactional file locking, system cron background jobs, PHP-FPM/OPcache sizing, and occ maintenance upgrades.

## Included Skills
- `redis-file-locking-and-system-cron-jobs` - Redis Transactional File Locking & System Cron Execution
- `s3-object-storage-and-notify-push-scaling` - S3 Object Storage, notify_push & PHP-FPM Pool Tuning
- `occ-maintenance-mode-and-sequential-upgrades` - Safe occ Maintenance Mode, Backups & Sequential Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2ddd5eb28043fec76c90bb9be5f0b9b97254b52c2ad1ac148ac1250090c6d984`)
- Verified `stateRoot`: `sha256-95001704e1e841fb45745efa5ffdcdda1ab79233ac5cf42ee635da3a2b48daf5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nextcloud-enterprise-postgres-redis-s3-pack/build.mjs
node examples/nextcloud-enterprise-postgres-redis-s3-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
