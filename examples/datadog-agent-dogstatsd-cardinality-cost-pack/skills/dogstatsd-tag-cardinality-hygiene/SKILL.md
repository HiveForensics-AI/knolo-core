---
name: dogstatsd-tag-cardinality-hygiene
description: Prevent runaway custom metric billing from unbounded pod or request IDs.
---
# DogStatsD Tag Cardinality Limits & Distribution Aggregation

## Operational Guidance
- Audit DogStatsD tags strictly to exclude high-cardinality fields (user_id, trace_id, raw URL paths) and set DD_DOGSTATSD_TAG_CARDINALITY=low or orchestrator instead of high unless justified.
- Enable DogStatsD client-side aggregation and UDS (Unix Domain Socket) transport to cut UDP packet drops and agent CPU overhead.
