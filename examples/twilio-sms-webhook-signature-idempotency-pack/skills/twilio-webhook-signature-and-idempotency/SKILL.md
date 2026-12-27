---
name: twilio-webhook-signature-and-idempotency
description: Block spoofed Twilio SMS/Voice webhooks and duplicate billing by validating X-Twilio-Signature against the exact external URL and deduplicating MessageSid.
---
# Twilio Webhook Verification & Idempotency

## Security & Delivery
- Validate `X-Twilio-Signature` using official `twilio.validateRequest(authToken, sig, fullExternalUrl, params)` on every inbound SMS, Voice TwiML, and `StatusCallback` endpoint—reconstruct `fullExternalUrl` using the exact public `https://` scheme and host seen by Twilio (beware reverse proxies terminating TLS and rewriting to `http://`).
- Deduplicate inbound messages and status callbacks using `MessageSid` / `CallSid` + `MessageStatus` monotonic transitions (`queued -> sent -> delivered`), returning HTTP 200/empty TwiML quickly (<5s) and offloading slow DB/AI work to a background queue.
- Never log raw `TWILIO_AUTH_TOKEN` or full OTP verification codes in application logs.
