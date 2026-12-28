---
name: qstash-signature-and-dlq-retries
description: Verify Upstash QStash Upstash-Signature JWTs over raw request bodies and configure idempotent retries.
---
# QStash JWT Signature Verification, Deduplication & DLQ Recovery

## Verified Asynchronous Delivery
- Always verify the `Upstash-Signature` JWT on every `qstash` webhook endpoint using both `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` against the exact raw request body before parsing JSON.
- Pass `Upstash-Deduplication-Id` on publish and enforce handler idempotency because retries on 5xx/timeouts deliver at-least-once; monitor the QStash Dead Letter Queue for poison jobs.
