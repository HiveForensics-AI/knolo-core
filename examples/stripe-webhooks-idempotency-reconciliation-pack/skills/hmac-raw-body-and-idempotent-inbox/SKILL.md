---
name: hmac-raw-body-and-idempotent-inbox
description: Prevent forged webhook replays and duplicate fulfillment charges.
---
# Raw-Body HMAC Signature Verification & Transactional Inbox

## Operational Guidance
- Verify payment webhook HMAC signatures strictly against the unmodified raw request bytes with timestamp tolerance checks (e.g., 5 minutes) before JSON parsing.
- Persist each webhook event ID into a unique-indexed inbox table inside the same DB transaction as state updates, guaranteeing strict idempotency across retries and out-of-order deliveries.
