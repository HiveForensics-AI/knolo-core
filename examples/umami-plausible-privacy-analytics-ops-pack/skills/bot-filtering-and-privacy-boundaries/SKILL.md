---
name: bot-filtering-and-privacy-boundaries
description: Enable bot/referrer filtering and verify zero PII enters custom event properties or URL query strings.
---
# Bot/Spam Filtering & Zero-PII Event Property Guardrails

## Operational Guidance
- Keep default bot/crawler user-agent filtering active and strip sensitive URL query parameters (token, email, reset_code) at the tracker config level before pageview beacons are transmitted.
- Lock administrative dashboard accounts behind SSO or strong unique passwords with rotated APP_SECRET/SECRET_KEY_BASE stored in a secrets manager.
