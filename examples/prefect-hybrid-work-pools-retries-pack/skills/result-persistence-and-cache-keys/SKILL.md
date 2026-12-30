---
name: result-persistence-and-cache-keys
description: Configure Prefect task retries with jitter, idempotent cache_key_fn, and S3/GCS result storage.
---
# Idempotent Retries, Cache Keys & Remote Result Persistence

## Operational Guidance
- Pair @task(retries=3, retry_delay_seconds=exponential_backoff(...), retry_jitter_factor=0.5) with explicit retry_condition_fn so only transient network/5xx errors retry while deterministic schema validation errors fail fast.
- Enable persist_result=True backed by S3/GCS with deterministic cache_key_fn on expensive upstream extraction tasks so flow reruns resume cleanly without re-querying source systems.
