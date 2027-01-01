# CockroachDB Distributed SQL, Raft Locality Zones, Multi-Region Survival Goals & Backup Pack

Original Apache-2.0 engineering runbook covering CockroachDB locality flags, REGIONAL BY ROW survival goals, Pebble cache sizing, and incremental S3 BACKUP/RESTORE.

## Included Skills
- `locality-flags-and-raft-quorum-zones` - Node Locality Flags, Odd Replicas & Clock Sync Guards
- `cache-sizing-and-schema-hotspot-avoidance` - Pebble Cache Sizing, UUID/Hash Keys & Contention Triage
- `incremental-backups-and-rolling-upgrades` - Scheduled S3 Incremental BACKUP & Safe Rolling Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 21fc68cb4f12704a94d65deadbd89dd2c28d43655782f65787ab2f0cbedc9fb4`)
- Verified `stateRoot`: `sha256-301b14262cfb03bba18d49effa6ee615b7ec511984550aea48e5fca29f39c20f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cockroachdb-multi-region-raft-backup-ops-pack/build.mjs
node examples/cockroachdb-multi-region-raft-backup-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
