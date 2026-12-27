---
name: lambda-idempotency-and-partial-batch-failures
description: Stop duplicate side effects and poison-pill batch loops in AWS Lambda using Powertools idempotency, ReportBatchItemFailures, and on-failure destinations.
---
# Idempotency & Partial Batch Failure Handling

## Event-Driven Correctness
- Treat every asynchronous and SQS/Kinesis Lambda invocation as **at-least-once**: guard writes with DynamoDB conditional idempotency keys (`Powertools for AWS Lambda Idempotency`).
- Enable `FunctionResponseTypes: ["ReportBatchItemFailures"]` on SQS/Kinesis event source mappings and return exact `{ batchItemFailures: [{ itemIdentifier }] }` so one bad message does not reprocess 9 already-succeeded messages.
- Configure an `OnFailure` destination (SQS/SNS) and `MaximumRetryAttempts` (`0–2`) on async Lambdas so failed events are never silently dropped.
