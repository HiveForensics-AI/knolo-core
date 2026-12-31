---
name: subkey-ttl-and-maxmemory-eviction-policies
description: Use KeyDB EXPIREMEMBER subkey TTLs cleanly and enforce explicit maxmemory + eviction policies.
---
# Subkey Expiration Hygiene & Bounded Memory Eviction

## Operational Guidance
- Set explicit maxmemory (70-75% of container RAM to leave fork headroom) with allkeys-lfu/volatile-lru for cache workloads or noeviction for durable state, alerting when evicted_keys or mem_fragmentation_ratio spikes.
- When using KeyDB-specific features like EXPIREMEMBER on hash/set fields, document compatibility boundaries clearly in case workloads ever need to fail back to Valkey/Redis.
