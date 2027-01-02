# AWS Kinesis Data Streams Shard Partitioning, Enhanced Fan-Out & Checkpoint Lag Monitoring Knowledge Pack

Real-time AWS streaming architecture for Kinesis shard throughput math, high-cardinality PartitionKeys, Enhanced Fan-Out consumers, and IteratorAgeMilliseconds alerts.

## Included Skills
- `kinesis-shard-math-and-hot-partition-keys` - 1 MB/s & 1,000 rec/s Per-Shard Limits, High-Cardinality PartitionKeys & PutRecords Partial Failures
- `kinesis-enhanced-fanout-and-bisect` - Enhanced Fan-Out (EFO) for Multi-Consumer Streams, BisectBatchOnFunctionError & ParallelizationFactor
- `kinesis-iterator-age-and-retention` - GetRecords.IteratorAgeMilliseconds Paging, 7-Day Retention Headroom & Checkpoint Durability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e95b14af6a87021a0cad10fc6f3e9c406a741112e49e5ea9043786aa2aa41a9f`)
- Verified `stateRoot`: `sha256-60aaa16b13e5dc6395a00f85ea6e6cd159dfd25769a81935999746999b05fe98`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-kinesis-shards-enhanced-fanout-pack/build.mjs
node examples/aws-kinesis-shards-enhanced-fanout-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
