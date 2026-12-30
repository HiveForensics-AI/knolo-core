# Apache Kafka MirrorMaker 2 Active-Active Geo-Replication, Offset Translation & Loop Prevention Knowledge Pack

Original Apache-2.0 engineering runbook covering Kafka MirrorMaker 2 RemoteClusterUtils offset checkpoints, IdentityReplicationPolicy vs prefixed topics, and lag monitoring.

## Included Skills
- `topic-naming-and-loop-prevention` - MirrorMaker 2 Loop Prevention & Replication Policy Design
- `checkpoint-offset-sync-and-consumer-failover` - Consumer-Group Offset Translation & Tested DR Failover
- `throughput-sizing-and-replication-lag-alerts` - Target-Side Placement, Compression & End-to-End Lag Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9f00866c85d9632bcfdb72992f6e685f8bfa8034aec6815a81cbbab694db9cdc`)
- Verified `stateRoot`: `sha256-d7997bdf0ae2dbe5d6ce5d07822a8489e9a23b7d6dec9911c07a9cad8bb9539b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mirrormaker2-kafka-geo-replication-pack/build.mjs
node examples/mirrormaker2-kafka-geo-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
