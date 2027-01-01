# Sentry Self-Hosted Relay Ingestion, Snuba ClickHouse Retention & Sampling Pack

Original Apache-2.0 engineering runbook covering Sentry Relay rate-limiting, Snuba/ClickHouse disk retention, Kafka consumer lag, and source-map artifact uploads.

## Included Skills
- `relay-quotas-and-snuba-retention` - Relay Dynamic Sampling, Per-Project Quotas & Snuba Retention
- `release-sourcemaps-and-pii-scrubbing` - CI Source-Map Uploads & Server-Side PII Data Scrubbing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0c62e4f915a6b4ce78541e394ae6f5044a6007ca578adb83fd07a921b48fe813`)
- Verified `stateRoot`: `sha256-a65c5ee5d0e4c94c9a0dc9348136619e6c93ceb55200ab1d8f2571fae7f4d7dc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sentry-self-hosted-relay-snuba-retention-pack/build.mjs
node examples/sentry-self-hosted-relay-snuba-retention-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
