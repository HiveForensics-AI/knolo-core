---
name: multi-context-targeting-and-pii
description: Bucket B2B rollouts consistently by organization context while redacting PII attributes from analytics events.
---
# Multi-Kind Context Bucketing, Private Attributes & Client-Side Exposure

## Privacy & Deterministic Rollouts
- Bucket B2B enterprise features on `organization` context keys rather than individual `user` keys so teammates inside the same tenant see a consistent UI.
- Mark emails, names, and IPs in `privateAttributes` so SDK analytics payloads never exfiltrate PII, and never expose internal operational/security kill-switches to client-side JS SDKs.
