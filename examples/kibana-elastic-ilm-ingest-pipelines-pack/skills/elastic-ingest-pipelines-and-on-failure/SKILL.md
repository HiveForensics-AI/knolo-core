---
name: elastic-ingest-pipelines-and-on-failure
description: Keep Elasticsearch/OpenSearch Ingest Pipelines resilient using Elastic Common Schema (ECS) fields, explicit on_failure handlers, and _simulate tests.
---
# Ingest Pipeline Hygiene & ECS Normalization

## Ingest Controls
- Normalize log/event fields to **Elastic Common Schema (ECS)** (`@timestamp`, `service.name`, `http.response.status_code`, `trace.id`, `error.message`) so cross-service Kibana Lens dashboards and SIEM detection rules work uniformly.
- Always define an `on_failure` processor block on every production Ingest Pipeline (tagging `error.message` and routing to a `logs-failed-*` data stream) so one unexpected field type never fails an entire `_bulk` batch.
- Test pipeline edits in CI via `POST _ingest/pipeline/_simulate` against real fixture documents before deploying.
