# pgBackRest Parallel PostgreSQL Backup, WAL Archive Verification & Point-in-Time Recovery Knowledge Pack

Original Apache-2.0 engineering runbook covering pgBackRest async WAL archiving, S3/GCS multi-repo retention, page checksum verification, and automated PITR restore drills.

## Included Skills
- `async-wal-archiving-and-spool-bounds` - Asynchronous WAL Archiving & pg_wal Disk Protection
- `multi-repo-retention-and-checksum-verification` - Multi-Repository Retention & Page-Checksum Backup Integrity
- `automated-pitr-and-delta-restore-drills` - Automated PITR Restore Verification & Delta Recovery Speedups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 162aa288140853085cddda47964b506eac8ef2a98d9c2170329d2991248890c1`)
- Verified `stateRoot`: `sha256-0a6281a12d2a10dc881fe7720961ddb61134fb98e6e9627a18778bf7b500e99c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgbackrest-pitr-stanza-archive-pack/build.mjs
node examples/pgbackrest-pitr-stanza-archive-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
