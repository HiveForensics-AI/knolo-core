# Preventing Loki LabelCardinalityExplosion & Stream Churn

## Designing Stream Labels Correctly
Every unique combination of Loki index labels creates a separate active chunk stream in ingesters (`LabelCardinalityExplosion`).
- Keep static low-cardinality labels only (`cluster`, `namespace`, `app`, `env`); never put `user_id`, `request_id`, `trace_id`, `pod_ip`, or HTTP path into stream labels.
- Store high-cardinality correlation fields (`trace_id`, `request_id`, `pod`) in **Structured Metadata** (Loki v3+ with TSDB v13 schema) so they are filterable at query time without multiplying index chunks.
- Enforce per-tenant `max_streams_per_user`, `max_label_names_per_series`, and `ingestion_rate_mb` limits in `limits_config` so one misconfigured microservice cannot take down shared ingesters.\n