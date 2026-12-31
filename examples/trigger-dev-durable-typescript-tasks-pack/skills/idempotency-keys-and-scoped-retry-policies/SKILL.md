---
name: idempotency-keys-and-scoped-retry-policies
description: Attach deterministic idempotencyKeys to Trigger.dev task triggers and avoid retrying non-retryable 4xx errors.
---
# Deterministic Idempotency Keys & Smart Task Retries

## Operational Guidance
- Pass idempotencyKeys.create([...]) when triggering billing, webhook, or LLM tasks from HTTP handlers so duplicate client clicks or webhook redeliveries return the existing run instead of executing side effects twice.
- Wrap non-retryable business or 4xx validation faults in AbortTaskRunError so Trigger.dev fails fast instead of burning retry attempts and external API credits.
