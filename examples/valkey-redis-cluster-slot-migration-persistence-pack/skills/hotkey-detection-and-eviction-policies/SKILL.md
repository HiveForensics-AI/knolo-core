---
name: hotkey-detection-and-eviction-policies
description: Keep single-threaded shards from stalling under skewed traffic.
---
# Hotkey Identification & Deterministic Eviction Policies

## Operational Guidance
- Sample hot keys using valkey-cli --hotkeys (with LFU eviction) or MONITOR sampling in short bursts, and spread multi-key commands across explicit {hashtag} prefixes carefully.
- Set maxmemory-policy noeviction on queue/state stores and allkeys-lfu on pure caches so behavior under memory pressure is intentional.
