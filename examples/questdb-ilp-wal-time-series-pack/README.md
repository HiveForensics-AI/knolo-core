# QuestDB InfluxDB Line Protocol (ILP), WAL Out-of-Order Commits & Partitioning Knowledge Pack

High-speed columnar time-series engineering for QuestDB ILP HTTP ingestion, WAL table recovery, SYMBOL capacity sizing, and designated-timestamp partitioning.

## Included Skills
- `questdb-ilp-http-and-wal-ingestion` - ILP over HTTP Auth/Feedback, WAL Tables & Handling Suspended WALs
- `questdb-symbol-capacity-and-partition-sizing` - SYMBOL Capacity Sizing, O3 Commit Lag & Partition Granularity
- `questdb-time-series-sql-and-os-limits` - SAMPLE BY / LATEST ON / ASOF JOIN Patterns & Linux vm.max_map_count

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52b9f94de08cdc7aa7f82c5980df6378c7e213bc448946295253482d543fcb27`)
- Verified `stateRoot`: `sha256-a4f9cfeff34e84ecb4e56b33387bcf63523c18f662ae23e940a4b0fd52860a4c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/questdb-ilp-wal-time-series-pack/build.mjs
node examples/questdb-ilp-wal-time-series-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
