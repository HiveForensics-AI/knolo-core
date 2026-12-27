---
name: shopify-hmac-webhooks-and-eventbridge
description: Prevent Shopify from disabling your app webhooks by verifying HMAC on raw bytes, acknowledging within 5 seconds, and deduplicating X-Shopify-Webhook-Id.
---
# Webhook Reliability & Compliance

## Webhook Hygiene
- Verify `X-Shopify-Hmac-Sha256` with constant-time comparison (`crypto.timingSafeEqual`) against the **exact raw request body** before JSON parsing, and deduplicate deliveries using `X-Shopify-Webhook-Id`.
- Always return HTTP `200 OK` within **5 seconds** by enqueueing payloads onto SQS/Redis (or routing webhooks directly into AWS EventBridge / GCP PubSub native Shopify destinations)—19 consecutive failed deliveries cause Shopify to automatically delete the webhook subscription!
- Implement all three mandatory compliance webhooks (`customers/data_request`, `customers/redact`, `shop/redact`) and handle `app/uninstalled` cleanly.
