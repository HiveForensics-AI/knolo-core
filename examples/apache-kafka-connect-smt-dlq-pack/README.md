# Kafka Connect Sink/Source Connectors, SMT Hygiene & DLQ Recovery Knowledge Pack

Original Apache-2.0 engineering runbook covering Kafka Connect cooperative incremental rebalancing, dead-letter queue headers, Schema Registry compatibility, and offset reset safety.

## Included Skills
- `connector-rebalancing-and-task-isolation` - Cooperative Incremental Rebalancing & Worker Pool Isolation
- `dlq-routing-and-poison-pills` - Dead-Letter Queue (DLQ) Headers, Tolerance & Poison-Pill Replay
- `smt-ordering-and-schema-evolution` - Single Message Transform (SMT) Performance & Schema Compatibility

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3b6be41d4ba17b70d7cbfbb43bcb847a4de8f12c375fbd282d2642496e5ad32a`)
- Verified `stateRoot`: `sha256-242dbf810d416f1d89328f1b1830b27193e1898f7b70a65b015c1d7746977c91`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-kafka-connect-smt-dlq-pack/build.mjs
node examples/apache-kafka-connect-smt-dlq-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
