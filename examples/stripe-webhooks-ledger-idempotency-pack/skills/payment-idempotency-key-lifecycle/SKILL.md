---
name: payment-idempotency-key-lifecycle
description: Generate deterministic idempotency keys per checkout intent and handle 5xx/timeout recovery safely.
---
# Payment Mutation Idempotency Keys & Recovery States

## Deterministic Key Generation
- Derive the `Idempotency-Key` from the immutable business intent (e.g. `charge:{orderId}:v{attempt}`) and persist it before calling `POST /v1/payment_intents` so network timeouts retry with the exact same key.
- Rotate to a new idempotency key only when the customer explicitly changes payment parameters (amount, currency, payment method), because Stripe rejects parameter mismatches on reused keys.
