# SQLite WAL Mode, Busy Timeout & Embedded Durability Knowledge Pack

Apache-2.0 embedded database pack for SQLite WAL concurrency, synchronous=NORMAL/FULL durability, IMMEDIATE write transactions, and Litestream/backup hygiene.

## Included Skills
- `sqlite-wal-busy-timeout-immediate` - SQLite WAL Mode, busy_timeout & BeginImmediateLock Write Transactions
- `sqlite-checkpoint-wal-bloat` - SQLite WAL Checkpoint Starvation, Synchronous Modes & Integrity Checks
- `sqlite-backups-nfs-corruption` - SQLite Safe Online Backups, Local Filesystem Requirement & VACUUM INTO

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0643d33cf38c9786498e056a0f3f612740e5b9d2fe3e80075036c5b8be833de1`)
- Verified `stateRoot`: `sha256-8174551c84b23fff5fd577562c2e140750438f0884ba444ac5d045441eb520e4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sqlite-wal-busy-timeout-durability-pack/build.mjs
node examples/sqlite-wal-busy-timeout-durability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
