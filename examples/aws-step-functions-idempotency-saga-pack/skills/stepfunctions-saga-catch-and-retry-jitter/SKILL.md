---
name: stepfunctions-saga-catch-and-retry-jitter
description: Handle partial multi-service failures cleanly in AWS Step Functions with JitterStrategy FULL retries and explicit Saga compensation states.
---
# Distributed Saga Compensation & Error Handling

## Failure Recovery
- Pair every mutating step (`ReserveInventory` -> `ChargePayment` -> `ShipOrder`) with an explicit `Catch` branch routing to idempotent reverse compensation states (`RefundPayment` -> `ReleaseInventory`) so partial failures never leave orphaned charges.
- Always configure `Retry` with `BackoffRate`, `MaxAttempts`, `JitterStrategy: FULL`, and explicit `ErrorEquals` (separating retryable transient errors like `States.Timeout`/5xx from non-retryable 4xx validation errors).
- Include `Lambda.ServiceException` and `Lambda.TooManyRequestsException` in Lambda task retry blocks.
