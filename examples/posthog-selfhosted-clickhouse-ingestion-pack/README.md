# PostHog Self-Hosted Product Analytics, ClickHouse Event Sharding, Kafka Pipelines & PII Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering PostHog ClickHouse/Kafka/Postgres sizing, reverse-proxy adblock resilience, feature-flag caching, and PII scrubbing.

## Included Skills
- `clickhouse-kafka-storage-sizing` - ClickHouse/Kafka/Postgres Separation & Ingestion Headroom
- `first-party-proxy-and-event-hygiene` - First-Party Reverse Proxy, Event Taxonomy & PII Scrubbing
- `feature-flag-local-eval-and-backups` - Local Server-Side Flag Evaluation & Metadata Backup Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5d71f0f120875cd1e4f657ab94d93f1426cfbf88c37f787cd973289d028e92c9`)
- Verified `stateRoot`: `sha256-0c359ec01bddca20bbfe3f9adccd0e07cb42065a7657ebc2eb97b9eaa7e856df`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/posthog-selfhosted-clickhouse-ingestion-pack/build.mjs
node examples/posthog-selfhosted-clickhouse-ingestion-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
