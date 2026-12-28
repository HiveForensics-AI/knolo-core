---
name: cdp-consent-management-and-pii-filtering
description: Stay GDPR/CCPA compliant in RudderStack/Segment by attaching user consent categories to every event and stripping PII before ad-network destinations.
---
# Consent Routing & Privacy Controls

## Compliance Rules
- Pass explicit user consent categories (`context.consentManagement.deniedConsentIds`) from your CMP into every client/server CDP call so analytics/advertising destinations are blocked automatically when users opt out.
- Apply RudderStack User Transformations / Segment Destination Filters to strip or SHA-256 hash PII (`email`, `phone`, `ip`) before forwarding events to third-party marketing/ad-pixel destinations.
- Wire user account deletion workflows directly into CDP Privacy/Suppression APIs to propagate GDPR/CCPA erasure requests across connected tools.
