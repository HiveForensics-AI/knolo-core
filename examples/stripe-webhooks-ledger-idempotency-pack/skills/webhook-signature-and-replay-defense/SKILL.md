---
name: webhook-signature-and-replay-defense
description: Verify Stripe-Signature HMAC over raw request bytes, reject stale timestamps, and deduplicate event IDs.
---
# Stripe Webhook Raw-Body HMAC Verification & Replay Protection

## Signature & Timestamp Checks
- Compute the HMAC-SHA256 signature against the exact raw UTF-8 request body before any JSON parser middleware mutates whitespace or key ordering.
- Enforce a strict timestamp tolerance (default 300 seconds) and use constant-time comparison across all `v1` signatures during webhook secret rotation.

## Durable Event Deduplication
- Insert `event.id` into a unique-constrained `stripe_events` table inside the same database transaction as business state updates; on duplicate conflict, return HTTP 200 immediately without re-applying side effects.
- Handle out-of-order delivery (`invoice.paid` arriving before `customer.subscription.updated`) by comparing monotonic `event.created` or fetching canonical object state from the API.
