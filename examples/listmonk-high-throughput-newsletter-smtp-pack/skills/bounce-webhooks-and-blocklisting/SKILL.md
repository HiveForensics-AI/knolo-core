---
name: bounce-webhooks-and-blocklisting
description: Enable listmonk automated bounce webhooks (SES/SendGrid/Postmark) to auto-blocklist hard bounces immediately.
---
# Automated Hard-Bounce Processing & Suppression Hygiene

## Operational Guidance
- Wire provider bounce/complaint webhooks (AWS SES SNS, Postmark, Mailgun) directly into listmonk bounce endpoints with hard-bounce threshold=1 -> blocklist and complaint -> blocklist so dead addresses are never emailed twice.
- Monitor bounce rate (<2%) and complaint rate (<0.1%) per campaign before scaling send velocity.
