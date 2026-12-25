# MySQL InnoDB Gap Locks, Deadlock Recovery & GTID Binlog Replication Knowledge Pack

Apache-2.0 MySQL operations pack for InnoDB clustered-index design, next-key/gap lock deadlock mitigation, ROW-format GTID binlogs, and online gh-ost/pt-osc migrations.

## Included Skills
- `mysql-innodb-gap-locks-deadlocks` - MySQL InnoDBGapLock, Isolation Levels & Deadlock Mitigation
- `mysql-innodb-buffer-pool-redo` - MySQL InnoDB Buffer Pool, Redo Log Sizing & Crash Durability
- `mysql-gtid-binlog-online-ddl` - MySQL GTID Replication, Semisync Durability & Online Schema Migrations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3562cf7dec0ea85606a06fe3e360037971ea2f21c7450963d0dce31f15edccf1`)
- Verified `stateRoot`: `sha256-baa3c8bc1985b88f07fd0d0ab9aae167425d498136cc9dc47a2e42c83c5fe10d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mysql-innodb-deadlocks-binlog-pack/build.mjs
node examples/mysql-innodb-deadlocks-binlog-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
