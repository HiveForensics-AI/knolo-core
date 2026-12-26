# pgBackRest Parallel WAL Archiving, Differential/Incremental Chains & PITR Verification Knowledge Pack

Enterprise PostgreSQL backup and recovery runbooks for pgBackRest async WAL archiving, S3 multi-repo redundancy, delta restores, and automated PITR drills.

## Included Skills
- `pgbackrest-async-wal-archive-and-spool` - Async Parallel WAL Archiving, archive-push-queue-max & Compression Tuning
- `pgbackrest-full-diff-incr-and-multi-repo` - Full/Diff/Incr Backup Chains, Retention Expiry & Dual-Repository Redundancy
- `pgbackrest-delta-restore-and-pitr-drills` - Delta Restores, target-action=promote & Automated Isolated PITR Testing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d364d5764512216444a0f300bdb4c19ca1dca7676ef9e7831490f7037f2c2e57`)
- Verified `stateRoot`: `sha256-b813a46b039f364ba03f7e680d54fdfcd1f83bb95da99ecbc774652249398008`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgbackrest-wal-archive-pitr-pack/build.mjs
node examples/pgbackrest-wal-archive-pitr-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
