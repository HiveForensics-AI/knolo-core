---
name: eventbridge-rules-filtering-and-dlq
description: Prevent dropped events and wasted invocations in AWS EventBridge by writing narrow event patterns and attaching an SQS DLQ to every target.
---
# EventBridge Rule Filtering & Delivery Guarantees

## Event Bus Standards
- Always attach an SQS **Dead-Letter Queue** (`DeadLetterConfig`) and an explicit `RetryPolicy` (`MaximumRetryAttempts`, `MaximumEventAgeInSeconds`) to every production `eventbridge` rule target so permission errors or prolonged downstream outages never drop events silently.
- Push filtering into EventBridge `EventPattern` (or EventBridge Pipes `FilterCriteria`) using prefix/suffix/numeric/exists rules so irrelevant events never invoke Lambda or Step Functions (saving 80%+ compute cost).
- Version event envelopes cleanly (`detail-type: "OrderCreated.v1"`, `source: "com.acme.orders"`) with a stable `eventId` for consumer deduplication.
