---
name: outbound-idempotency-and-nightly-reconciliation
description: Eliminate double charges on network timeouts and detect drift early.
---
# Deterministic Outbound Idempotency Keys & Ledger Reconciliation

## Operational Guidance
- Attach deterministic idempotency keys derived from order/attempt IDs on every outbound charge or refund API call, and return HTTP 200 immediately after enqueueing heavy webhook work.
- Run a nightly reconciliation job comparing internal ledger rows against provider settlement exports and alert on any penny mismatch.
