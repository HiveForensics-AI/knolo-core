---
name: stream-maps-pii-hashing-and-schema-drift
description: Filter or hash PII columns in-flight with Singer stream_maps and alert on target schema drift.
---
# In-Flight Stream-Map PII Hashing & Schema-Drift Guardrails

## Operational Guidance
- Configure Singer stream_maps (or dedicated mapper plugins) to drop unused columns and hash sensitive fields (email, phone, SSN) in-flight before data ever lands in raw warehouse tables.
- Set target hard_delete, add_record_metadata, and schema-evolution policies explicitly and pair Meltano runs with downstream dbt source freshness and schema tests to catch upstream SaaS API changes immediately.
