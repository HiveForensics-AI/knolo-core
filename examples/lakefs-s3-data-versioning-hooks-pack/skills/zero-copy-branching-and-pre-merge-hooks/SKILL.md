---
name: zero-copy-branching-and-pre-merge-hooks
description: Gate lakeFS merges to main with deterministic pre-commit and pre-merge Lua/webhook schema and quality hooks.
---
# Zero-Copy S3 Branching & Automated Pre-Merge Quality Hooks

## Operational Guidance
- Isolate every ML dataset refresh or Spark ingestion job on its own zero-copy lakeFS branch and attach _lakefs_actions YAML pre-merge hooks (schema checks, Parquet integrity, PII scan, non-empty partition checks) before merging into main.
- Keep pre-commit hooks lightweight and fast (or use Lua hooks running in-process) while delegating heavy statistical profiling to asynchronous webhook services with explicit timeouts.
