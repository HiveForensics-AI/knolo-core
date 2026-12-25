---
name: grpc-deadlines-cancellation
description: Enforcing end-to-end DeadlinePropagation, bounding streaming retries, and handling DEADLINE_EXCEEDED/CANCELLED cleanly.
---

# gRPC DeadlinePropagation, Context Cancellation & Retry Safety

## End-to-End Budget Enforcement
- Enforce DeadlinePropagation on every outbound unary and streaming RPC: forward the remaining caller deadline downstream instead of resetting a fresh 30s timeout at every hop so dead requests stop consuming backend CPU immediately.
- Restrict gRPC service-config automatic retries (`retryPolicy`) strictly to idempotent methods and transient status codes (`UNAVAILABLE`), paired with `retryThrottling` (`maxTokens`, `tokenRatio`).
