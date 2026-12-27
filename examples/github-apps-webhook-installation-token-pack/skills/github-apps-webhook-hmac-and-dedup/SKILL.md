---
name: github-apps-webhook-hmac-and-dedup
description: Secure and stabilize GitHub App webhook receivers with timingSafeEqual HMAC verification, X-GitHub-Delivery deduplication, and <10s HTTP 202 acknowledgment.
---
# Webhook Verification & Delivery Safety

## Receiver Standards
- Always verify `X-Hub-Signature-256` (`sha256=<hex>`) using `crypto.timingSafeEqual` over the exact **raw UTF-8 payload bytes** before parsing JSON, rejecting missing or mismatched signatures with HTTP `401`.
- Acknowledge webhook deliveries within **10 seconds** (ideally `< 500ms` with HTTP `202 Accepted`) after enqueueing to a durable worker queue, deduplicating redeliveries via `X-GitHub-Delivery` UUID.
- Check `installation.id` and verify repository ownership on every event rather than assuming all installations belong to one trusted org.
