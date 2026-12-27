---
name: adyen-braintree-hmac-webhooks-and-async
description: Prevent payment spoofing and lost orders in Adyen/Braintree by verifying HMAC signatures, returning [accepted]/200 immediately, and driving fulfillment from webhooks.
---
# Adyen & Braintree Webhook Architecture

## Payment State Integrity
- Never mark an order paid solely from a browser redirect or client SDK callback—drive final order fulfillment from server-to-server webhooks (`AUTHORISATION`, `CAPTURE`, `REFUND`, `CHARGEBACK`) verified via HMAC-SHA256 (`adyen` `hmacValidator.validateHMAC` or Braintree `webhookNotification.parse`).
- Respond to Adyen webhooks with HTTP `200` / `[accepted]` within a few seconds after persisting the raw event durably to an inbox/queue; slow handlers trigger retries and block subsequent notifications.
- Model payment state transitions as an explicit monotonic state machine guarded by `pspReference` + `eventCode` deduplication so out-of-order `AUTHORISATION` vs `CAPTURE` retries stay idempotent.
