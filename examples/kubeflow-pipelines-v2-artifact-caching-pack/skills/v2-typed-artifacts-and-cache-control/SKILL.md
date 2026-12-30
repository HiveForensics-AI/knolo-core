---
name: v2-typed-artifacts-and-cache-control
description: Use KFP v2 Input[Dataset]/Output[Model] typed artifacts and explicit set_caching_options on non-deterministic tasks.
---
# KFP v2 Typed Artifacts & Safe Step Memoization

## Operational Guidance
- Exchange datasets, metrics, and models via KFP v2 typed Input/Output[Dataset|Model|Metrics] handles backed by S3/MinIO so ML Metadata (MLMD) records complete end-to-end lineage automatically.
- Disable step caching explicitly (task.set_caching_options(False)) on tasks reading live external APIs, current timestamps, or mutable database tables so scheduled daily retrains never reuse stale cached outputs.
