---
name: stepfunctions-standard-vs-express-semantics
description: Choose the right AWS Step Functions workflow type and prevent duplicate workflow runs using deterministic execution names and payload size guards.
---
# Step Functions Standard vs Express & Idempotency

## Orchestration Contracts
- Use **Standard** workflows in `stepfunctions` for long-running, auditable business processes (payments, order fulfillment, human approvals) needing exactly-once step semantics and up to 1-year execution history; use **Express** workflows strictly for high-volume, short (<5 min), idempotent event processing.
- Supply a deterministic execution `name` (e.g. `order-${orderId}-v1`) on `StartExecution` to guarantee built-in 90-day deduplication against duplicate triggers.
- Keep state payloads well under the `256 KiB` limit by storing large documents in S3 and passing only `{ bucket, key, sha256 }` pointers through the state machine.
