---
name: sqs-dlq-max-receive-count-and-redrive
description: Recover failed SQS workloads safely using maxReceiveCount 3-5, retention longer than source queues, and rate-limited DLQ redrive.
---
# Dead-Letter Queue Governance & Redrive

## Failure Recovery
- Set `maxReceiveCount` to `3–5` (never `1`, which sends transient blips straight to DLQ) and set DLQ `MessageRetentionPeriod` to `14 days` so engineers have ample time to inspect and patch bugs.
- Alert on `ApproximateNumberOfMessagesVisible > 0` on every production DLQ and `ApproximateAgeOfOldestMessage` on primary queues.
- After deploying a bug fix, sample a few DLQ messages first, then execute rate-limited native redrive (`StartMessageMoveTask` with `MaxNumberOfMessagesPerSecond`) so redriving 50k backlog messages does not DDoS downstream services.
