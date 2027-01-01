# TiDB, TiKV & PD Raft Hotspot Scheduling, BR Backup & Placement Rules Pack

Original Apache-2.0 engineering runbook covering TiDB auto_random primary keys, PD hotspot balancing, TiKV RocksDB compaction tuning, and BR S3 backups.

## Included Skills
- `auto-random-keys-and-pd-hotspot-mitigation` - AUTO_RANDOM Keys & PD Write-Hotspot Mitigation
- `br-snapshot-and-pitr-log-backup` - BR Distributed S3 Snapshots & Continuous PITR Log Backup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d3c07f495e4a67b5820974db1ea7802c3f10acc005aac380b7926666fc1ae429`)
- Verified `stateRoot`: `sha256-f7eb893d31f6553e090798d719bfba590b6aa077e7b9e8432c23a679c57b38a0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tidb-tikv-pd-raft-hotspot-scheduling-pack/build.mjs
node examples/tidb-tikv-pd-raft-hotspot-scheduling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
