---
name: release-sourcemaps-and-pii-scrubbing
description: Upload minified frontend source maps via sentry-cli in CI and scrub tokens/PII before event ingestion.
---
# CI Source-Map Uploads & Pre-Send PII Scrubbing

## Operational Guidance
- Integrate sentry-cli releases files upload-sourcemaps into CI release jobs pointing at GlitchTip with matching release SHA tags so production stack traces resolve to exact TypeScript lines without shipping public .map files.
- Configure SDK beforeSend hooks to strip Authorization headers, cookies, and email/phone fields before events leave client browsers or backend services.
