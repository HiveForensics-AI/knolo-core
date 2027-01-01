# pgBackRest Production PostgreSQL Backups, Async WAL Archiving, S3 Repo & PITR Drills Pack

Original Apache-2.0 engineering runbook covering pgBackRest async parallel archiving, differential/incremental S3 repos, AES-256 encryption, and automated PITR recovery.

## Included Skills
- `async-parallel-wal-archiving` - Asynchronous Parallel WAL Archiving & Spool Bounds
- `s3-encrypted-repo-and-retention` - AES-256 Encrypted Multi-Repo S3 & Retention Policies
- `automated-pitr-restore-and-verify` - pgBackRest Verify & Automated PITR Recovery Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a5d649cc3106936711919f5cdd8eaa77ee84d0373c1d32fbff80b96887046d65`)
- Verified `stateRoot`: `sha256-d08c3d32bebb9dab01b5d24932af73cfb92de158511b8ed09318ee1fc5f2b784`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgbackrest-stanza-s3-async-archive-pitr-pack/build.mjs
node examples/pgbackrest-stanza-s3-async-archive-pitr-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
