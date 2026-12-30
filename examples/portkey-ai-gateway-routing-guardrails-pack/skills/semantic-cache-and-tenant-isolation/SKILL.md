---
name: semantic-cache-and-tenant-isolation
description: Tune Portkey simple/semantic cache namespaces and similarity thresholds without cross-tenant data leakage.
---
# Tenant-Isolated Caching & Conservative Semantic Thresholds

## Operational Guidance
- Always partition Portkey cache keys by explicit x-portkey-cache-namespace (combining tenant_id, prompt_version, and authorization role) so cached LLM answers never leak across customers or stale prompt releases.
- Use exact simple caching for deterministic extraction/classification prompts and keep semantic cache similarity thresholds strict (>= 0.95) only on public FAQ or knowledge-base queries.
