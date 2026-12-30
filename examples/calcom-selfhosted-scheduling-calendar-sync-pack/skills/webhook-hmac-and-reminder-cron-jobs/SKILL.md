---
name: webhook-hmac-and-reminder-cron-jobs
description: Sign Cal.com booking webhooks with HMAC secrets and monitor reminder/workflow trigger endpoints.
---
# HMAC-Signed Booking Webhooks & Reliable Reminder Triggers

## Operational Guidance
- Attach strong secret tokens to every Cal.com Webhook subscription and verify X-Cal-Signature-256 HMAC digests on downstream CRM/billing receivers before mutating customer records.
- Protect Cal.com scheduled reminder/workflow cron endpoints with CRON_API_KEY and wire dead-man's-switch heartbeat monitoring so missed email/SMS booking reminders alert immediately.
