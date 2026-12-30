# GlitchTip Lightweight Sentry-Compatible Error Tracking, Celery Worker Scaling & Source-Map Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering GlitchTip Django/Celery event-ingestion pipelines, PostgreSQL event retention cleanup, and private source-map uploads.

## Included Skills
- `celery-redis-ingestion-and-rate-limits` - Async Celery Ingestion & Noisy-Project Event Quotas
- `postgres-retention-and-vacuum-cleanup` - PostgreSQL Event Retention & Table-Bloat Prevention
- `release-sourcemaps-and-pii-scrubbing` - CI Source-Map Uploads & Pre-Send PII Scrubbing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9c3f2992bf2986ce4f76dd4dcb94c6f4e977d3c3f24df93c062bf80949646600`)
- Verified `stateRoot`: `sha256-b4aae2bbf71fec2899c4ffb65b02835a49a95ef3c6227af0a3072ccb60178d08`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/glitchtip-sentry-compatible-error-tracking-pack/build.mjs
node examples/glitchtip-sentry-compatible-error-tracking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
