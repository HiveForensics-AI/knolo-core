---
name: datadog-custom-metrics-cardinality-control
description: Slash Datadog custom-metric overage bills 60%+ by banning high-cardinality tags (user_id, pod_uid, url) and configuring Metrics Without Limits.
---
# Datadog Custom Metric Cardinality Governance

## Cost & Cardinality Rules
- Never attach unbounded tags (`user_id`, `request_id`, `trace_id`, raw URLs, ephemeral `pod_name` on business metrics) to `datadog` custom metrics—every unique tag combination multiplies billable custom-metric volume.
- Use **Metrics Without Limits** to query only allowlisted tags (`env`, `service`, `region`, `status_class`) in Datadog UI while dropping unused noisy tags from indexing without changing app code.
- Emit latency metrics as **Distributions** (`dd.distribution(...)`) rather than legacy client-side Histograms so global P95/P99 aggregations remain mathematically accurate across pods.
