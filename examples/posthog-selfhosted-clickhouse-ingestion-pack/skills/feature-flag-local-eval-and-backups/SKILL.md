---
name: feature-flag-local-eval-and-backups
description: Use PostHog server-side local flag evaluation to cut /decide latency and protect PostgreSQL metadata backups.
---
# Local Server-Side Flag Evaluation & Metadata Backup Hygiene

## Operational Guidance
- Configure PostHog backend SDKs with personal API key local evaluation polling (featureFlagPollingInterval) so high-QPS API endpoints evaluate feature flags in memory without synchronous /decide HTTP calls on every request.
- Back up PostHog PostgreSQL (dashboards, cohorts, flags, users, API keys) daily to encrypted S3 alongside ClickHouse backups or documented event-reingestion retention windows.
