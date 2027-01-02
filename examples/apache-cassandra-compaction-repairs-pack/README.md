# Apache Cassandra Tombstone Hygiene, Compaction & Quorum Repairs Knowledge Pack

Apache-2.0 wide-column operations pack for Cassandra partition sizing, tombstone threshold avoidance, LOCAL_QUORUM consistency, and incremental nodetool repairs.

## Included Skills
- `cassandra-tombstones-partitions` - Cassandra Partition Sizing & TombstoneScanAbort Prevention
- `cassandra-compaction-strategies` - Cassandra Compaction Strategy Selection (UCS, TWCS, LCS, STCS)
- `cassandra-quorum-repair-gc-grace` - Cassandra LOCAL_QUORUM Consistency & Scheduled Repairs Within gc_grace_seconds

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 515b1e94f3b9715440981184b19c8c813e1c12013037e3c7c779d52a97cf6366`)
- Verified `stateRoot`: `sha256-70a8c34e08900175c1f6b224ef1c4e1c05d336292e7786a3aaf004c592b77647`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-cassandra-compaction-repairs-pack/build.mjs
node examples/apache-cassandra-compaction-repairs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
