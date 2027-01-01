---
name: release-sourcemaps-and-pii-scrubbing
description: Ensure readable stack traces while keeping tokens and PII out of crash dumps.
---
# CI Source-Map Uploads & Server-Side PII Data Scrubbing

## Operational Guidance
- Upload versioned source maps and debug symbols from CI with sentry-cli sourcemaps inject + upload rather than serving public .map files in production.
- Enable Sentry Relay server-side PII scrubbing rules for Authorization headers, cookies, credit cards, and custom internal secret patterns.
