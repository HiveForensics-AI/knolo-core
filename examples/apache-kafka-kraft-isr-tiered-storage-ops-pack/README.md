# Apache Kafka KRaft Quorum, min.insync.replicas & Tiered Storage Pack

Original Apache-2.0 engineering runbook covering Kafka KRaft controller quorums, acks=all durability, consumer group rebalance tuning, and remote log tiering.

## Included Skills
- `kraft-quorum-and-durability-guarantees` - KRaft Controller Quorum & Zero-Data-Loss Producer Settings
- `cooperative-sticky-rebalance-and-tiering` - Cooperative Sticky Rebalancing & Remote Tiered Storage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 63c78e9cbbc873df3e0482de6b6402e7b18e14baadf5e0592f02c65e0ea4979b`)
- Verified `stateRoot`: `sha256-a9fcd0a9268bcb8dee6d07fb44da983847fe06d5dfced0f9fde7f71a8343a787`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-kafka-kraft-isr-tiered-storage-ops-pack/build.mjs
node examples/apache-kafka-kraft-isr-tiered-storage-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
