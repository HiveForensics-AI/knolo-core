# Litestream Continuous SQLite WAL Replication to S3, Checkpoint Blocking & Restore Drills Knowledge Pack

Durable single-node SQLite production operations with Litestream continuous WAL streaming, long-read checkpoint safety, and automated point-in-time restore drills.

## Included Skills
- `litestream-wal-and-checkpoint-safety` - WAL Mode, busy_timeout & Preventing Long-Read WAL Bloat Under Litestream
- `litestream-s3-sync-and-retention` - Sync Interval vs S3 PUT Cost, Retention Windows & Object Encryption
- `litestream-restore-drills-and-exec-wrapper` - Idempotent Startup Restore (-if-db-not-exists), Point-in-Time Recovery & Signal Forwarding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2a58bcfe1d5f4d54788d358e8972e41cad9a4c35853183421abfd677b0991c66`)
- Verified `stateRoot`: `sha256-b8d8379187d4e36489babda0cabdc863f053dc26555a3ea98d4cc593c71ffaa3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/litestream-sqlite-s3-replication-pack/build.mjs
node examples/litestream-sqlite-s3-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
