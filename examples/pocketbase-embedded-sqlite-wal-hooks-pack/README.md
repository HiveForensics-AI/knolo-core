# PocketBase Go Embedded SQLite WAL, Row-Level API Rules, S3 Storage & Litestream Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering PocketBase SQLite WAL concurrency limits, declarative collection API rules, S3 file storage, and safe zero-downtime backups.

## Included Skills
- `collection-api-rules-and-field-guards` - Fail-Closed Collection API Rules & Privilege-Escalation Guards
- `sqlite-wal-single-node-and-s3-offload` - Local NVMe SQLite WAL Hygiene & S3 File Offload
- `migrations-and-superadmin-hardening` - Versioned pb_migrations & Superuser UI Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d24de000a3f40318a87bb082111157703ef77a1fa06df45c6db126f80cc5eb73`)
- Verified `stateRoot`: `sha256-8c8ae6db82bf2c962e817814bdb9ce69976cc154a06da415c5dc7a5171bd8065`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pocketbase-embedded-sqlite-wal-hooks-pack/build.mjs
node examples/pocketbase-embedded-sqlite-wal-hooks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
