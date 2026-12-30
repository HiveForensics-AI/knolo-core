# Strimzi Kubernetes Kafka KRaft Migration, Cruise Control Rebalancing & mTLS Authz Knowledge Pack

Original Apache-2.0 engineering runbook covering Strimzi KafkaNodePool KRaft topologies, Cruise Control partition rebalancing, and SCRAM/mTLS ACL governance.

## Included Skills
- `kraft-nodepools-and-storage-topology` - Strimzi KafkaNodePool KRaft Separation & Rack Awareness
- `cruise-control-safe-rebalancing` - Cruise Control Rebalance Approval & Replication Throttling
- `mtls-user-operator-and-acls` - Least-Privilege KafkaUser mTLS & Entity Operator Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 17e41f9ebbf6ca268fcb617be5123705978ff8df6f00b2357331b0cdce5d15ea`)
- Verified `stateRoot`: `sha256-44d45d133061c7bf4ad632668b41542865d43d80088981b9c1616f8ed820248b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/strimzi-kafka-kraft-operator-pack/build.mjs
node examples/strimzi-kafka-kraft-operator-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
