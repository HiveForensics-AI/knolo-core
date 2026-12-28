---
name: kibana-runtime-fields-and-query-guardrails
description: Stop ad-hoc Kibana Discover/Lens queries from overloading data nodes by promoting hot runtime fields to index-time mappings and bounding refresh intervals.
---
# Query Cost Guardrails & Runtime Fields

## Performance Operations
- Use Kibana **Runtime Fields** (Painless scripts evaluated at query time) only for exploratory ad-hoc triage or rare fields—immediately promote frequently filtered/aggregated runtime fields into indexed mappings via Ingest Pipelines to avoid full-scan CPU spikes.
- Set sensible default time-picker windows (`Last 15 minutes` / `Last 1 hour`, never `Last 30 days`) and disable aggressive `5s` auto-refresh on executive wallboard dashboards.
- Monitor Kibana task manager lag (`kibana_task_manager`) and alert rule execution durations so heavy watcher/alerting queries never starve interactive UI users.
