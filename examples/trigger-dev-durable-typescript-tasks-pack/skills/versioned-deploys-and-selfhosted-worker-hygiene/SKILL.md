---
name: versioned-deploys-and-selfhosted-worker-hygiene
description: Pin Trigger.dev task deployments to immutable releases and monitor PostgreSQL, Redis, and ClickHouse in self-hosted setups.
---
# Immutable Task Deploys & Self-Hosted Infrastructure Hygiene

## Operational Guidance
- Deploy tasks from CI (npx trigger.dev@latest deploy) alongside application releases so in-flight runs finish against their pinned task version while new triggers route cleanly to the latest build.
- In self-hosted Trigger.dev clusters, size PostgreSQL, Redis, S3/R2 payload storage, and worker container CPU/memory presets explicitly, alerting on run queue depth and dead-letter failures.
