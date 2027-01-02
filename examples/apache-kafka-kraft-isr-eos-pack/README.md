# Apache Kafka KRaft Quorum, ISR Durability & Exactly-Once Transactions Knowledge Pack

Apache-2.0 production engineering pack for Kafka KRaft controller quorums, min.insync.replicas durability, idempotent/transactional producers, and cooperative rebalancing.

## Included Skills
- `kafka-kraft-isr-durability` - Kafka KRaft Quorum, InSyncReplicas & Unclean Leader Election
- `kafka-eos-transactions-idempotence` - Kafka Idempotent Producers, EOS Transactions & Read-Committed Consumers
- `kafka-cooperative-rebalance-lag` - Kafka CooperativeStickyAssignor, Consumer Lag & Poison-Pill DLQs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b38b7bcfb4d40191078779010550bcf759cf41c244fd9ee023a973cc2fb6a4e8`)
- Verified `stateRoot`: `sha256-fff06d9285ac21d1d75e13f57b119938d3a0ad01e66e3c3e9154b84fcc65ce3f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-kafka-kraft-isr-eos-pack/build.mjs
node examples/apache-kafka-kraft-isr-eos-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
