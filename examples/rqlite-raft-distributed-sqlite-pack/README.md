# rqlite Raft-Replicated SQLite Consensus, Read Consistency Levels & Snapshot Compaction Knowledge Pack

Original Apache-2.0 engineering runbook covering rqlite Raft quorum sizing, none/weak/strong read consistency trade-offs, and automatic Raft log snapshot compaction.

## Included Skills
- `raft-quorum-and-non-voting-read-replicas` - rqlite Raft Voter Sizing & Non-Voting Read Replicas
- `read-consistency-levels-and-batching` - Read Consistency Trade-Offs & High-Throughput Write Batching
- `snapshot-thresholds-and-backup-verification` - Raft Log Snapshot Compaction & Hot SQLite Backup Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6ad002de6ab2fbcc66dbba3ea8d1ab319150dd16626fc3ce7761014533dd037b`)
- Verified `stateRoot`: `sha256-22bb4db82528e8dc950db7a829d7220167b269dd1cdcbc7f7490d3a7fe83e807`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rqlite-raft-distributed-sqlite-pack/build.mjs
node examples/rqlite-raft-distributed-sqlite-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
