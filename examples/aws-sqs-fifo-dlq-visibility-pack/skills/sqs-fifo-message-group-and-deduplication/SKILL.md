---
name: sqs-fifo-message-group-and-deduplication
description: Prevent head-of-line blocking in AWS SQS FIFO queues by using fine-grained MessageGroupId keys, perMessageGroupId deduplication, and explicit DeduplicationIds.
---
# SQS FIFO Ordering & Throughput Design

## FIFO Invariants
- Never use a single static `MessageGroupId` (like `'default'`) across all tenants in a FIFO queue—one poison-pill message blocks the entire group; partition `MessageGroupId` at the finest natural entity boundary (`account_id` or `order_id`) and enable **High Throughput FIFO** (`DeduplicationScope: messageGroup`, `FifoThroughputLimit: perMessageGroupId`).
- Remember SQS FIFO deduplication only lasts **5 minutes**; use explicit deterministic `MessageDeduplicationId` values plus durable consumer-side idempotency for longer windows.
- Pair FIFO queues strictly with FIFO Dead-Letter Queues (standard DLQs cannot attach to FIFO source queues).
