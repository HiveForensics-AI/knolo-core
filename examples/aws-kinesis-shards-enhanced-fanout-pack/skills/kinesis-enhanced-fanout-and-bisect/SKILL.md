---
name: kinesis-enhanced-fanout-and-bisect
description: Isolate multi-consumer Kinesis read throughput with Enhanced Fan-Out (EFO) and stop poison-pill records from stalling shards via BisectBatchOnFunctionError.
---
# Multi-Consumer EFO & Poison-Pill Protection

## Consumer Architecture
- When **3+ independent consumers** read the same Kinesis stream, register dedicated **Enhanced Fan-Out (EFO)** HTTP/2 push consumers (`2 MB/s` dedicated per shard per consumer, ~70ms latency) instead of sharing one `2 MB/s` polling quota.
- On Lambda Kinesis Event Source Mappings, always enable `BisectBatchOnFunctionError: true`, set `MaximumRetryAttempts` (`3–5`) + `MaximumRecordAgeInSeconds`, and attach an `OnFailure` SQS/SNS destination so one malformed record splits out cleanly instead of blocking the entire shard until 24h expiry.
- Increase `ParallelizationFactor` (up to `10` concurrent batches per shard) when per-PartitionKey ordering permits higher concurrency without adding shards.
