# Azure Event Hubs Partition Sizing, Blob Checkpointing & Native Capture to Parquet/Avro Knowledge Pack

High-throughput Azure streaming standards for Event Hubs immutable partition counts, Storage Blob checkpointing, dedicated consumer groups, and native Event Hubs Capture.

## Included Skills
- `event-hubs-partitions-and-consumer-groups` - Upfront Partition Sizing, Dedicated Consumer Groups & Balanced PartitionKey Distribution
- `event-hubs-checkpointing-and-idempotency` - Blob Storage Checkpointing, Batch Checkpoint Cadence & At-Least-Once Idempotency
- `event-hubs-capture-and-throughput-units` - Native Event Hubs Capture to Data Lake, Auto-Inflate TU Caps & Lag Monitoring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7c4691759d8b583e08c0d1f8a4c8f8893f32a644f52b500a198f967c7aca63bb`)
- Verified `stateRoot`: `sha256-3ea6011c5c513e0935f9faba11d6dfb849aa6ddf504fefa0efe0463fe8aef83d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-event-hubs-capture-checkpoints-pack/build.mjs
node examples/azure-event-hubs-capture-checkpoints-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
