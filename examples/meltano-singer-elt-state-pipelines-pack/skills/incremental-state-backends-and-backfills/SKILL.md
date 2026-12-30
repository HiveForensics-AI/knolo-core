---
name: incremental-state-backends-and-backfills
description: Persist Meltano Singer STATE bookmarks in PostgreSQL/S3 backends and execute safe isolated state backfills.
---
# Durable State Backends & Safe Bookmark Recovery

## Operational Guidance
- Configure a shared durable Meltano state_backend (PostgreSQL, S3, or GCS) rather than local SQLite in containerized schedulers so Airflow/Prefect/Kubernetes workers resume from the exact last incremental bookmark.
- Before running a full-refresh backfill on a large stream, inspect and back up the existing bookmark via meltano state get <state_id>, and test narrow stream selection (--select) first.
