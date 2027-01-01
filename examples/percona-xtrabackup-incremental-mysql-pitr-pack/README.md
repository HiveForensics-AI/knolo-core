# Percona XtraBackup Hot MySQL/InnoDB Backups, Incremental Chains, Streaming & PITR Pack

Original Apache-2.0 engineering runbook covering XtraBackup non-blocking InnoDB backups, xbstream+zstd compression, AES-256 encryption, and binlog point-in-time recovery.

## Included Skills
- `hot-backup-xbstream-and-zstd-encryption` - Non-Blocking Hot Backups with xbstream, Zstd & Encryption
- `incremental-chains-and-apply-log-only` - Incremental Backup Chains & --apply-log-only Preparation
- `binlog-pitr-and-automated-restore-drills` - Binlog Point-in-Time Recovery (PITR) & Restore Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9f7a8ed02890cb7bf9bb6b2c51f34d61a55dc5b580465a9e701db7983161ec2b`)
- Verified `stateRoot`: `sha256-66ce3a5b8dfa413783c72a91b5f421b14e7aea6b55990a0e04b33014d1bb0936`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/percona-xtrabackup-incremental-mysql-pitr-pack/build.mjs
node examples/percona-xtrabackup-incremental-mysql-pitr-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
