---
name: sqs-visibility-timeout-and-heartbeat
description: Eliminate premature duplicate deliveries and empty-receive billing in AWS SQS by sizing VisibilityTimeout >= 6x Lambda/worker timeout and enabling 20s long polling.
---
# AWS SQS Visibility Timeout & Long Polling Rules

## Delivery Safety
- Size `sqs` `VisibilityTimeout` to at least **6x** your Lambda function timeout (or renew visibility periodically via `ChangeMessageVisibility` heartbeats for long-running ECS/EKS workers) so slow jobs do not become visible to a second worker mid-flight.
- Always set `ReceiveMessageWaitTimeSeconds = 20` (Long Polling) on queues to eliminate wasteful empty-receive polling calls and cut SQS request charges.
- Explicitly delete processed messages (`DeleteMessageBatch`) only after durable commit, and always check batch response `Failed` arrays.
