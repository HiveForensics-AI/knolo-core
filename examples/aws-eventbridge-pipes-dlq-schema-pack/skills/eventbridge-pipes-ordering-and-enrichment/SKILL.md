---
name: eventbridge-pipes-ordering-and-enrichment
description: Connect SQS/DynamoDB Streams/Kafka to targets reliably via EventBridge Pipes while preserving partition ordering and bounding enrichment latency.
---
# EventBridge Pipes Reliability

## Pipe Architecture
- Use EventBridge Pipes to bridge DynamoDB Streams, Kinesis, or SQS directly to Step Functions, API Destinations, or EventBridge buses without writing custom polling glue Lambdas.
- When connecting ordered sources (DynamoDB Streams / SQS FIFO), configure `BatchSize`, `MaximumBatchingWindowInSeconds`, and `OnPartialBatchItemFailure: AUTOMATIC_BISECT` (for streams) with an explicit DLQ so one corrupt record does not block a shard forever.
- Keep Pipe enrichment stages fast and deterministic (prefer API Gateway / Step Functions Express / slim Lambda) and monitor `ExecutionFailed` / `ExecutionThrottled` CloudWatch metrics.
