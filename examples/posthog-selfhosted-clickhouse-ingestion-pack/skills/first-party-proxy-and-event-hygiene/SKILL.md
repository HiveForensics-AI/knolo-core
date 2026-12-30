---
name: first-party-proxy-and-event-hygiene
description: Route PostHog ingestion via a first-party reverse proxy, disable noisy autocapture where unnecessary, and scrub PII.
---
# First-Party Reverse Proxy, Event Taxonomy & PII Scrubbing

## Operational Guidance
- Proxy PostHog ingestion endpoints (/e, /decide, /static) through a first-party subdomain/path on your CDN/reverse proxy (forwarding X-Forwarded-For cleanly) for reliable telemetry without leaking third-party origins.
- Enable strict session-replay input masking (maskAllInputs: true) and strip emails, tokens, and query-string secrets via property-filter transformations before events land in ClickHouse.
