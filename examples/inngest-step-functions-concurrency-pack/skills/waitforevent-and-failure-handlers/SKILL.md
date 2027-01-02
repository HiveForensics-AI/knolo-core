---
name: waitforevent-and-failure-handlers
description: Correlate human approvals with step.waitForEvent match expressions and distinguish permanent 4xx errors from transient retries.
---
# step.waitForEvent Correlation, NonRetriableError & onFailure

## Clean Error & Approval Flows
- Throw `NonRetriableError` on permanent validation or 400/404 business errors so workers do not waste retry backoff slots, and attach an `onFailure` handler to mark records failed and alert ops.
- Always specify tight `match` expressions and finite `timeout` durations on `step.waitForEvent` calls, handling the `null` timeout branch explicitly.
