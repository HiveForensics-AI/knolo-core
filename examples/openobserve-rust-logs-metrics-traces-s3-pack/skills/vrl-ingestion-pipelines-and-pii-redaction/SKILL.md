---
name: vrl-ingestion-pipelines-and-pii-redaction
description: Use OpenObserve VRL (Vector Remap Language) ingestion functions to parse, normalize, and redact sensitive fields.
---
# In-Flight VRL Log Parsing & PII Redaction Pipelines

## Operational Guidance
- Attach VRL transformation functions on ingestion streams to extract structured fields, drop noisy health checks, and mask tokens/emails before data is flushed into immutable Parquet partitions.
- Standardize stream names and partition keys (service, env, severity) so SQL and PromQL queries prune partitions rapidly without scanning entire buckets.
