---
name: low-cardinality-labels-and-structured-metadata
description: Eliminate Loki index explosions and OOMing ingesters caused by dynamic labels.
---
# Low-Cardinality Stream Labels & Structured Metadata

## Operational Guidance
- Keep Loki stream labels strictly to low-cardinality infrastructure keys (cluster, namespace, app, env) and put high-cardinality fields (trace_id, user_id, pod_uid) into structured_metadata (schema v13 TSDB).
- Configure limits_config reject_old_samples, max_streams_per_user, and max_line_size_truncate so one misbehaving pod cannot crash the cluster log pipeline.
