---
name: scheduled-ci-rebuilds-and-readonly-secrets
description: Trigger scheduled Evidence.dev source rebuilds after dbt/SQLMesh finishes using read-only CI credentials.
---
# Event-Driven Data Rebuilds & Read-Only Source Credentials

## Operational Guidance
- Trigger Evidence rebuilds via repository_dispatch or webhook immediately after upstream dbt/SQLMesh/dlt jobs succeed (instead of blind cron polling) so stakeholders never view stale half-loaded figures.
- Inject EVIDENCE_SOURCE__* connection secrets solely in protected CI build jobs using read-only warehouse roles, never committing connection.options.yaml credentials to Git.
