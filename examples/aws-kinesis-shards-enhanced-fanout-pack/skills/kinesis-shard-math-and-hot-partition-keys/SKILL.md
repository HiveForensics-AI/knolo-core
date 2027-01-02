---
name: kinesis-shard-math-and-hot-partition-keys
description: Prevent ProvisionedThroughputExceededException in AWS Kinesis by spreading PartitionKeys uniformly and retrying FailedRecordCount items in PutRecords.
---
# AWS Kinesis Shard Throughput & Producer Hygiene

## Ingestion Rules
- Respect hard per-shard `kinesis` limits (`1 MB/s` or `1,000 records/s` write; `2 MB/s` shared read): choose high-cardinality `PartitionKey` values (e.g. `entity_id` or `UUID`) rather than low-cardinality keys (`country`, `event_type`) that overload a single hot shard.
- Always inspect `FailedRecordCount` in `PutRecords` responses—HTTP `200 OK` can still contain individually throttled records that **must** be retried with exponential backoff + jitter.
- Use **On-Demand** capacity mode for unpredictable bursty streams (auto-scales up to 200 MB/s+) and **Provisioned** mode with auto-scaling only when steady predictable traffic justifies cost savings.
