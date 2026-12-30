# Umami & Plausible Privacy-First Web Analytics, ClickHouse/Postgres Partitioning & Edge Caching Knowledge Pack

Original Apache-2.0 engineering runbook covering Umami/Plausible cookie-free GDPR analytics, PostgreSQL/ClickHouse sizing, script CDN caching, and spam referrer filtering.

## Included Skills
- `storage-scaling-and-partition-retention` - Analytics Database Indexing, Partitioning & Retention Hygiene
- `script-proxying-and-csp-headers` - First-Party Tracker Script Caching & Clean CSP Headers
- `bot-filtering-and-privacy-boundaries` - Bot/Spam Filtering & Zero-PII Event Property Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cb92f81737fa983f80db1e352f8c843534b5e12919cfa29f2e198d4ca39b82b5`)
- Verified `stateRoot`: `sha256-62b7ee02cfcdeaaa0785883cdafec7737e7ca5358967e73cd9c58355ca6bf461`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/umami-plausible-privacy-analytics-ops-pack/build.mjs
node examples/umami-plausible-privacy-analytics-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
